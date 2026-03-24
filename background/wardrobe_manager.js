/**
 * File: wardrobe_manager.js
 * Purpose: Quản lý logic thêm, bớt, đọc dữ liệu tủ đồ (Wardrobe items) từ Local Storage hoặc Supabase
 * Layer: Application / Feature
 *
 * Data Contract:
 * - Exports: handleAddToWardrobe, handleGetWardrobe
 *
 * Special routing:
 * - data.category === 'outfit' → lưu vào saved_outfits (không phải wardrobe_items)
 *   Dùng cho ảnh người mẫu toàn thân được thêm từ web làm "Outfit inspiration"
 */

import { supabase } from '../extension/config.js';
import { isDemoMode, isGuestMode, getAuthToken } from './auth_state_manager.js';
import { MOCK_USER, demoState } from './ENVIRONMENT_CONFIG.js';
import { log } from './debug_logger.js';
import { handleSaveOutfit } from './outfit_manager.js';

export async function handleAddToWardrobe(data) {
    const demoMode = await isDemoMode();

    // STEP 0: Block guest user (chưa đăng nhập thực sự) — không phải demo mode cố ý
    if (demoMode) {
        const guest = await isGuestMode();
        if (guest) {
            console.warn('[Fitly] Blocked: guest user tried to add to wardrobe without login.');
            return { success: false, error: 'Cần đăng nhập để lưu vào tủ đồ', requireLogin: true };
        }
    }

    // STEP 1: Nếu user chọn category "outfit" → lưu vào saved_outfits, không vào wardrobe_items
    // Dùng cho ảnh người mẫu toàn thân / lookbook từ web
    if (data.category === 'outfit') {
        const result = await handleSaveOutfit({
            name: data.name || null,
            result_image_url: data.image_url,
            clothing_image_url: null,
            model_image_url: null,
            source_type: 'external',
            source_url: data.source_url || null,
        });
        // Tag response để modal biết đây là outfit (không phải wardrobe item)
        return { ...result, savedAsOutfit: true };
    }

    // STEP 2: Demo mode → in-memory + local storage
    if (demoMode) {
        const newItem = {
            id: 'wardrobe-' + Date.now(),
            user_id: MOCK_USER.id,
            image_url: data.image_url,
            name: data.name || 'New Item',
            category: data.category || 'other',
            source_url: data.source_url,
            storage_type: data.storage_type || 'external',
            created_at: new Date().toISOString(),
        };

        const storage = await chrome.storage.local.get(['demo_wardrobe', 'demo_data_initialized']);
        let wardrobe = storage.demo_data_initialized
            ? (storage.demo_wardrobe || [])
            : (storage.demo_wardrobe || []);

        const exists = wardrobe.find(item => item.image_url === data.image_url);
        if (exists) {
            return { success: true, item: exists, message: 'Đã có trong tủ đồ' };
        }

        wardrobe.unshift(newItem);
        await chrome.storage.local.set({ demo_wardrobe: wardrobe });
        demoState.wardrobe = wardrobe;

        log('[Fitly] Added to wardrobe (demo):', newItem.name, 'Total:', wardrobe.length);
        return { success: true, item: newItem };
    }

    // STEP 3: Authenticated → Supabase
    try {
        const token = await getAuthToken();
        if (!token) {
            return { success: false, error: 'Cần đăng nhập để lưu vào tủ đồ' };
        }

        const tokenData = await chrome.storage.local.get('user');
        const userId = tokenData.user?.id;

        if (!userId) {
            return { success: false, error: 'Không tìm thấy thông tin người dùng' };
        }

        const { data: existing } = await supabase
            .from('wardrobe_items')
            .select('id, image_url, name')
            .eq('image_url', data.image_url)
            .maybeSingle();

        if (existing) {
            return { success: true, item: existing, message: 'Đã có trong tủ đồ' };
        }

        const { data: newItem, error } = await supabase
            .from('wardrobe_items')
            .insert({
                user_id: userId,
                image_url: data.image_url,
                name: data.name || 'New Item',
                category: data.category || 'other',
                source_url: data.source_url,
                storage_type: data.storage_type || 'external',
                thumbnail_cached: data.thumbnail_cached || false,
            })
            .select()
            .single();

        if (error) {
            console.error('[Fitly] Error inserting wardrobe item:', error);
            return { success: false, error: 'Không thể lưu vào tủ đồ' };
        }

        const storage = await chrome.storage.local.get('demo_wardrobe');
        let wardrobe = storage.demo_wardrobe || [];
        wardrobe.unshift(newItem);
        await chrome.storage.local.set({ demo_wardrobe: wardrobe });

        log('[Fitly] Added to wardrobe (DB):', newItem.name);
        return { success: true, item: newItem };

    } catch (error) {
        console.error('[Fitly] Exception in handleAddToWardrobe:', error);
        return { success: false, error: error.message };
    }
}

export async function handleGetWardrobe(data = {}) {
    const demoMode = await isDemoMode();

    if (demoMode) {
        const storage = await chrome.storage.local.get(['demo_wardrobe', 'demo_data_initialized']);
        let items = storage.demo_data_initialized
            ? (storage.demo_wardrobe || [])
            : (storage.demo_wardrobe || []);
        demoState.wardrobe = items;

        if (data.category) {
            items = items.filter(item => item.category === data.category);
        }
        return { success: true, items, total: items.length };
    }

    try {
        const token = await getAuthToken();
        if (!token) {
            const storage = await chrome.storage.local.get('demo_wardrobe');
            let items = storage.demo_wardrobe || [];
            if (data.category) {
                items = items.filter(item => item.category === data.category);
            }
            return { success: true, items, total: items.length };
        }

        let query = supabase
            .from('wardrobe_items')
            .select('*')
            .order('created_at', { ascending: false });

        if (data.category) {
            query = query.eq('category', data.category);
        }

        const { data: items, error } = await query;

        if (error) {
            console.error('[Fitly] Error loading wardrobe:', error);
            const storage = await chrome.storage.local.get('demo_wardrobe');
            let localItems = storage.demo_wardrobe || [];
            if (data.category) {
                localItems = localItems.filter(item => item.category === data.category);
            }
            return { success: true, items: localItems, total: localItems.length };
        }

        // Filter out tombstoned URLs before writing to local cache
        // This prevents deleted wardrobe items from resurrecting after re-login
        let filteredItems = items;
        try {
            const tombstoneStore = await chrome.storage.local.get(['fitly_deleted_wardrobe_urls']);
            const deletedUrls = new Set(tombstoneStore.fitly_deleted_wardrobe_urls || []);
            if (deletedUrls.size > 0) {
                filteredItems = items.filter(item => {
                    const url = item.image_url || item.imageUrl;
                    return !url || !deletedUrls.has(url);
                });
                if (filteredItems.length !== items.length) {
                    log('[Fitly] Filtered', items.length - filteredItems.length, 'tombstoned items from wardrobe cloud data');
                }
            }
        } catch (_) { /* tombstone check non-critical */ }

        await chrome.storage.local.set({ demo_wardrobe: filteredItems });
        demoState.wardrobe = filteredItems;

        log('[Fitly] Loaded wardrobe from DB:', filteredItems.length, 'items');
        return { success: true, items: filteredItems, total: filteredItems.length };

    } catch (error) {
        console.error('[Fitly] Exception in handleGetWardrobe:', error);
        const storage = await chrome.storage.local.get('demo_wardrobe');
        let items = storage.demo_wardrobe || [];
        if (data.category) {
            items = items.filter(item => item.category === data.category);
        }
        return { success: true, items, total: items.length };
    }
}

/**
 * Upload ảnh quần áo từ device/URL lên Supabase Storage → lưu vào wardrobe_items.
 * Nhận base64 image → upload to storage → insert DB record.
 *
 * @param {Object} data - { base64Image: string, name: string, category: string }
 * @returns {{ success: boolean, item?: object, error?: string, requireLogin?: boolean }}
 */
export async function handleUploadClothingToWardrobe(data) {
    const demoMode = await isDemoMode();

    // STEP 0: Block guest
    if (demoMode) {
        const guest = await isGuestMode();
        if (guest) {
            return { success: false, error: 'Cần đăng nhập để upload vào tủ đồ', requireLogin: true };
        }
    }

    const { base64Image, name, category } = data;
    if (!base64Image) {
        return { success: false, error: 'Không có ảnh để upload' };
    }

    // STEP 1: Demo mode → save base64 directly (no storage upload)
    if (demoMode) {
        const newItem = {
            id: 'wardrobe-' + Date.now(),
            user_id: MOCK_USER.id,
            image_url: base64Image, // Store base64 directly for demo
            name: name || 'Uploaded Item',
            category: category || 'other',
            source_url: '',
            storage_type: 'uploaded',
            created_at: new Date().toISOString(),
        };

        const storage = await chrome.storage.local.get('demo_wardrobe');
        let wardrobe = storage.demo_wardrobe || [];
        wardrobe.unshift(newItem);
        await chrome.storage.local.set({ demo_wardrobe: wardrobe });
        demoState.wardrobe = wardrobe;

        log('[Fitly] Uploaded to wardrobe (demo):', newItem.name);
        return { success: true, item: newItem };
    }

    // STEP 2: Authenticated → Upload to Supabase Storage + insert DB
    try {
        const token = await getAuthToken();
        if (!token) {
            return { success: false, error: 'Cần đăng nhập để upload vào tủ đồ', requireLogin: true };
        }

        const tokenData = await chrome.storage.local.get('user');
        const userId = tokenData.user?.id;
        if (!userId) {
            return { success: false, error: 'Không tìm thấy thông tin người dùng' };
        }

        // Convert base64 to Blob
        const base64Data = base64Image.split(',')[1];
        const mimeMatch = base64Image.match(/^data:([^;]+);/);
        const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
        const ext = mime.split('/')[1] || 'jpg';
        const byteString = atob(base64Data);
        const arrayBuffer = new ArrayBuffer(byteString.length);
        const uint8Array = new Uint8Array(arrayBuffer);
        for (let i = 0; i < byteString.length; i++) {
            uint8Array[i] = byteString.charCodeAt(i);
        }
        const blob = new Blob([uint8Array], { type: mime });

        // Upload to Supabase Storage
        const fileName = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { data: uploadData, error: uploadError } = await supabase
            .storage
            .from('users')
            .upload(fileName, blob, {
                contentType: mime,
                cacheControl: '31536000',
                upsert: false,
            });

        if (uploadError) {
            console.error('[Fitly] Storage upload error:', uploadError);
            // Fallback: nếu bucket chưa tồn tại, lưu trực tiếp base64 URL
            // (sẽ tạo bucket riêng nếu cần)
            return await _fallbackSaveWithBase64(userId, base64Image, name, category);
        }

        // Get public URL
        const { data: urlData } = supabase
            .storage
            .from('users')
            .getPublicUrl(fileName);

        const publicUrl = urlData?.publicUrl;
        if (!publicUrl) {
            return await _fallbackSaveWithBase64(userId, base64Image, name, category);
        }

        // Insert DB record
        const { data: newItem, error: dbError } = await supabase
            .from('wardrobe_items')
            .insert({
                user_id: userId,
                image_url: publicUrl,
                name: name || 'Uploaded Item',
                category: category || 'other',
                source_url: '',
                storage_type: 'uploaded',
            })
            .select()
            .single();

        if (dbError) {
            console.error('[Fitly] DB insert error:', dbError);
            return { success: false, error: 'Không thể lưu vào tủ đồ' };
        }

        // Update local cache
        const localStore = await chrome.storage.local.get('demo_wardrobe');
        let wardrobe = localStore.demo_wardrobe || [];
        wardrobe.unshift(newItem);
        await chrome.storage.local.set({ demo_wardrobe: wardrobe });

        log('[Fitly] Uploaded to wardrobe (DB):', newItem.name, 'URL:', publicUrl);
        return { success: true, item: newItem };

    } catch (error) {
        console.error('[Fitly] Exception in handleUploadClothingToWardrobe:', error);
        return { success: false, error: error.message };
    }
}

/**
 * Fallback: Nếu Supabase Storage chưa sẵn sàng, lưu external URL (base64 data URL).
 * Không lý tưởng nhưng cho phép tính năng hoạt động ngay.
 */
async function _fallbackSaveWithBase64(userId, base64Image, name, category) {
    try {
        const { data: newItem, error } = await supabase
            .from('wardrobe_items')
            .insert({
                user_id: userId,
                image_url: base64Image.substring(0, 500) + '...', // Don't store full base64 in DB
                name: name || 'Uploaded Item',
                category: category || 'other',
                source_url: '',
                storage_type: 'uploaded_fallback',
            })
            .select()
            .single();

        if (error) {
            return { success: false, error: 'Fallback save failed: ' + error.message };
        }

        // Store full base64 in local storage for display
        const localStore = await chrome.storage.local.get('demo_wardrobe');
        let wardrobe = localStore.demo_wardrobe || [];
        const localItem = { ...newItem, image_url: base64Image };
        wardrobe.unshift(localItem);
        await chrome.storage.local.set({ demo_wardrobe: wardrobe });

        log('[Fitly] Uploaded to wardrobe (fallback):', newItem.name);
        return { success: true, item: localItem };
    } catch (err) {
        return { success: false, error: err.message };
    }
}

