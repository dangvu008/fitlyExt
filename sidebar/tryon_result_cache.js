/**
 * File: tryon_result_cache.js
 * Purpose: IndexedDB cache cho kết quả try-on — tránh gọi API trùng lặp
 * Layer: Infrastructure
 * Domain: TryOn → [sidebar, background]
 *
 * Data Contract:
 * - Input: fingerprint (hash of model+clothing+quality), try-on result data
 * - Output: cached result object or null
 *
 * Flow:
 * 1. generateFingerprint(modelUrl, clothingUrls, quality) → SHA-256 hash
 * 2. getCached(fingerprint) → result or null (with TTL + LRU check)
 * 3. cacheResult(fingerprint, data) → save to IndexedDB
 * 4. Auto cleanup: TTL 7 days, max 100 entries, LRU eviction
 *
 * Edge Cases:
 * - Same images in different order → same fingerprint (sorted)
 * - data: URLs → hash from URL itself (stable within session)
 * - Expired entries → auto-purge on read
 * - Quota exceeded → evict oldest accessed entries
 */

const TRYON_CACHE_DB_NAME = 'fitly_tryon_result_cache';
const TRYON_CACHE_STORE = 'tryon_results';
const TRYON_CACHE_VERSION = 1;
const TRYON_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const TRYON_CACHE_MAX_ENTRIES = 100;

let _tryonCacheDb = null;

// =============================================
// DATABASE
// =============================================

function openTryonCacheDB() {
    if (_tryonCacheDb) return Promise.resolve(_tryonCacheDb);

    return new Promise((resolve, reject) => {
        const request = indexedDB.open(TRYON_CACHE_DB_NAME, TRYON_CACHE_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(TRYON_CACHE_STORE)) {
                const store = db.createObjectStore(TRYON_CACHE_STORE, { keyPath: 'fingerprint' });
                store.createIndex('accessedAt', 'accessedAt', { unique: false });
                store.createIndex('cachedAt', 'cachedAt', { unique: false });
            }
        };

        request.onsuccess = (event) => {
            _tryonCacheDb = event.target.result;
            resolve(_tryonCacheDb);
        };

        request.onerror = (event) => {
            console.error('[TryonCache] DB open error:', event.target.error);
            reject(event.target.error);
        };
    });
}

// =============================================
// FINGERPRINT GENERATION
// =============================================

/**
 * Tạo fingerprint cho combo model + clothing + quality
 * Dùng URL-based hashing (stable across sessions)
 * Sort clothing URLs để cùng combo dù thứ tự khác vẫn match
 *
 * @param {string} modelImageUrl - URL ảnh model
 * @param {string[]} clothingImageUrls - Array URLs ảnh quần áo
 * @param {string} quality - 'standard' | 'hd'
 * @returns {Promise<string>} 32-char hex fingerprint
 */
async function generateFingerprint(modelImageUrl, clothingImageUrls, quality) {
    // Normalize: sort clothing URLs, trim whitespace
    const normalizedModel = normalizeUrl(modelImageUrl);
    const normalizedClothing = clothingImageUrls
        .map(url => normalizeUrl(url))
        .sort();

    const content = [
        normalizedModel,
        ...normalizedClothing,
        quality || 'standard'
    ].join('|');

    // SHA-256 hash → 32-char hex
    const encoder = new TextEncoder();
    const data = encoder.encode(content);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/**
 * Normalize URL để tạo fingerprint ổn định
 * - HTTP URLs: strip query params dễ thay đổi (token, timestamp)
 * - data: URLs: dùng hash 200 ký tự đầu (vì toàn bộ quá dài)
 * - Blob URLs: dùng nguyên URL (chỉ valid trong session)
 */
function normalizeUrl(url) {
    if (!url) return '';

    // data: URLs — lấy 200 chars đầu (đủ unique cho fingerprint)
    if (url.startsWith('data:')) {
        return url.substring(0, 200);
    }

    // HTTP URLs — giữ path, strip variable query params
    try {
        const parsed = new URL(url);
        // Giữ origin + pathname (stable)
        // Bỏ query string vì tokens/timestamps thay đổi
        return parsed.origin + parsed.pathname;
    } catch {
        return url;
    }
}

// =============================================
// CACHE OPERATIONS
// =============================================

/**
 * Lưu kết quả try-on vào cache
 *
 * @param {string} fingerprint - từ generateFingerprint()
 * @param {Object} data
 * @param {string} data.resultImageUrl - URL ảnh kết quả (permanent)
 * @param {string} data.tryonId - UUID từ tryon_history
 * @param {string} data.modelImageUrl - URL ảnh model (reference)
 * @param {string[]} data.clothingImageUrls - URLs ảnh clothing (reference)
 * @param {string} data.quality - 'standard' | 'hd'
 */
async function cacheResult(fingerprint, data) {
    try {
        const db = await openTryonCacheDB();

        // Enforce max entries — evict oldest if needed
        await enforceMaxEntries(db);

        const tx = db.transaction(TRYON_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(TRYON_CACHE_STORE);
        const now = Date.now();

        const record = {
            fingerprint,
            resultImageUrl: data.resultImageUrl,
            tryonId: data.tryonId || null,
            modelImageUrl: data.modelImageUrl || '',
            clothingImageUrls: data.clothingImageUrls || [],
            quality: data.quality || 'standard',
            cachedAt: now,
            accessedAt: now,
        };

        await new Promise((resolve, reject) => {
            const request = store.put(record);
            request.onsuccess = resolve;
            request.onerror = reject;
        });

        console.log('[TryonCache] ✅ Cached result:', fingerprint.substring(0, 8) + '...');
    } catch (error) {
        console.warn('[TryonCache] Cache write failed:', error.message);
    }
}

/**
 * Lấy kết quả try-on đã cache
 * Trả null nếu miss hoặc expired
 * Update accessedAt cho LRU tracking
 *
 * @param {string} fingerprint
 * @returns {Promise<Object|null>} cached result or null
 */
async function getCached(fingerprint) {
    try {
        const db = await openTryonCacheDB();
        const tx = db.transaction(TRYON_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(TRYON_CACHE_STORE);

        return new Promise((resolve) => {
            const request = store.get(fingerprint);

            request.onsuccess = () => {
                const record = request.result;
                if (!record) {
                    resolve(null);
                    return;
                }

                // Check TTL — expired?
                if (Date.now() - record.cachedAt > TRYON_CACHE_MAX_AGE_MS) {
                    store.delete(fingerprint); // Cleanup expired
                    console.log('[TryonCache] Entry expired:', fingerprint.substring(0, 8) + '...');
                    resolve(null);
                    return;
                }

                // Check result URL still looks valid
                if (!record.resultImageUrl || record.resultImageUrl.length < 10) {
                    store.delete(fingerprint);
                    resolve(null);
                    return;
                }

                // Update accessedAt for LRU
                record.accessedAt = Date.now();
                store.put(record);

                console.log('[TryonCache] 🎯 Cache HIT:', fingerprint.substring(0, 8) + '...');
                resolve({
                    resultImageUrl: record.resultImageUrl,
                    tryonId: record.tryonId,
                    modelImageUrl: record.modelImageUrl,
                    clothingImageUrls: record.clothingImageUrls,
                    quality: record.quality,
                    cachedAt: record.cachedAt,
                });
            };

            request.onerror = () => resolve(null);
        });
    } catch (error) {
        console.warn('[TryonCache] Cache read failed:', error.message);
        return null;
    }
}

/**
 * Xóa 1 entry hoặc toàn bộ cache
 * @param {string} [fingerprint] - nếu truyền → xóa 1; không truyền → xóa tất cả
 */
async function invalidateCache(fingerprint) {
    try {
        const db = await openTryonCacheDB();
        const tx = db.transaction(TRYON_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(TRYON_CACHE_STORE);

        if (fingerprint) {
            store.delete(fingerprint);
            console.log('[TryonCache] Invalidated:', fingerprint.substring(0, 8) + '...');
        } else {
            store.clear();
            console.log('[TryonCache] 🗑️ All cache cleared');
        }
    } catch (error) {
        console.warn('[TryonCache] Invalidation failed:', error.message);
    }
}

/**
 * Lấy thống kê cache
 */
async function getCacheStats() {
    try {
        const db = await openTryonCacheDB();
        const tx = db.transaction(TRYON_CACHE_STORE, 'readonly');
        const store = tx.objectStore(TRYON_CACHE_STORE);

        return new Promise((resolve) => {
            const request = store.count();
            request.onsuccess = () => resolve({
                count: request.result,
                maxEntries: TRYON_CACHE_MAX_ENTRIES,
                ttlDays: TRYON_CACHE_MAX_AGE_MS / (24 * 60 * 60 * 1000),
            });
            request.onerror = () => resolve({ count: 0, maxEntries: TRYON_CACHE_MAX_ENTRIES });
        });
    } catch {
        return { count: 0, maxEntries: TRYON_CACHE_MAX_ENTRIES };
    }
}

// =============================================
// INTERNAL: EVICTION & CLEANUP
// =============================================

/**
 * Enforce max entries — evict LRU (least recently accessed)
 */
async function enforceMaxEntries(db) {
    const tx = db.transaction(TRYON_CACHE_STORE, 'readwrite');
    const store = tx.objectStore(TRYON_CACHE_STORE);

    const countReq = store.count();
    const count = await new Promise(r => { countReq.onsuccess = () => r(countReq.result); });

    if (count < TRYON_CACHE_MAX_ENTRIES) return;

    // Evict oldest accessed entries
    const toEvict = count - TRYON_CACHE_MAX_ENTRIES + 1; // +1 to make room for new entry
    const index = store.index('accessedAt');
    const cursorReq = index.openCursor(); // oldest first (ascending)
    let evicted = 0;

    await new Promise((resolve) => {
        cursorReq.onsuccess = (event) => {
            const cursor = event.target.result;
            if (cursor && evicted < toEvict) {
                cursor.delete();
                evicted++;
                cursor.continue();
            } else {
                if (evicted > 0) {
                    console.log(`[TryonCache] Evicted ${evicted} LRU entries`);
                }
                resolve();
            }
        };
        cursorReq.onerror = resolve;
    });
}

/**
 * Invalidate cache entries by result image URL.
 * Used when user deletes an outfit — we don't have the fingerprint,
 * but we have the result image URL. Scans all entries and removes matches.
 *
 * @param {string} resultImageUrl - URL of the deleted result image
 */
async function invalidateByResultUrl(resultImageUrl) {
    if (!resultImageUrl) return;
    try {
        const db = await openTryonCacheDB();
        const tx = db.transaction(TRYON_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(TRYON_CACHE_STORE);
        const normalizedTarget = normalizeUrl(resultImageUrl);

        const request = store.openCursor();
        let removed = 0;

        await new Promise((resolve) => {
            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (!cursor) {
                    if (removed > 0) {
                        console.log(`[TryonCache] 🗑️ Invalidated ${removed} cache entries for deleted result`);
                    }
                    resolve();
                    return;
                }

                const record = cursor.value;
                const normalizedStored = normalizeUrl(record.resultImageUrl);
                if (normalizedStored === normalizedTarget) {
                    cursor.delete();
                    removed++;
                }
                cursor.continue();
            };
            request.onerror = () => resolve();
        });
    } catch (error) {
        console.warn('[TryonCache] invalidateByResultUrl failed:', error.message);
    }
}

// =============================================
// EXPOSE GLOBALLY
// =============================================

window.tryonResultCache = {
    generateFingerprint,
    getCached,
    cacheResult,
    invalidateCache,
    invalidateByResultUrl,
    getCacheStats,
};
