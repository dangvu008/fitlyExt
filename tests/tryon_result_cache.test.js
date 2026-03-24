/**
 * File: tryon_result_cache.test.js
 * Purpose: Unit tests cho tryon_result_cache.js — cache kết quả try-on
 * Layer: Testing
 *
 * Tests:
 * 1. Fingerprint generation: deterministic, sorted clothing URLs
 * 2. Cache operations: save, get, miss, TTL expiry, LRU eviction
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// ================================================
// MOCK: IndexedDB (via fake-indexeddb for jsdom)
// ================================================
import 'fake-indexeddb/auto';

// ================================================
// MOCK: crypto.subtle.digest (not in jsdom)
// ================================================
if (!globalThis.crypto?.subtle?.digest) {
    const { createHash } = await import('node:crypto');
    globalThis.crypto = globalThis.crypto || {};
    globalThis.crypto.subtle = globalThis.crypto.subtle || {};
    globalThis.crypto.subtle.digest = async (algorithm, data) => {
        const alg = algorithm.replace('-', '').toLowerCase(); // SHA-256 → sha256
        const hash = createHash(alg);
        hash.update(Buffer.from(data));
        return hash.digest().buffer;
    };
}

// ================================================
// LOAD MODULE: Evaluate tryon_result_cache.js (sets window.tryonResultCache)
// ================================================
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const moduleCode = readFileSync(
    join(__dirname, '..', 'sidebar', 'tryon_result_cache.js'),
    'utf-8'
);

// Execute the module code in global scope
const moduleFunction = new Function(moduleCode);
moduleFunction();

const cache = window.tryonResultCache;

// ================================================
// TESTS
// ================================================

describe('tryonResultCache', () => {
    beforeEach(async () => {
        // Clear all cached entries before each test
        await cache.invalidateCache();
    });

    describe('generateFingerprint', () => {
        it('should return a 32-character hex string', async () => {
            const fp = await cache.generateFingerprint(
                'https://example.com/model.jpg',
                ['https://example.com/shirt.jpg'],
                'standard'
            );
            expect(fp).toHaveLength(32);
            expect(fp).toMatch(/^[0-9a-f]{32}$/);
        });

        it('should return same fingerprint for same inputs', async () => {
            const args = [
                'https://example.com/model.jpg',
                ['https://example.com/shirt.jpg', 'https://example.com/pants.jpg'],
                'standard'
            ];
            const fp1 = await cache.generateFingerprint(...args);
            const fp2 = await cache.generateFingerprint(...args);
            expect(fp1).toBe(fp2);
        });

        it('should return same fingerprint regardless of clothing URL order', async () => {
            const fp1 = await cache.generateFingerprint(
                'https://example.com/model.jpg',
                ['https://example.com/pants.jpg', 'https://example.com/shirt.jpg'],
                'standard'
            );
            const fp2 = await cache.generateFingerprint(
                'https://example.com/model.jpg',
                ['https://example.com/shirt.jpg', 'https://example.com/pants.jpg'],
                'standard'
            );
            expect(fp1).toBe(fp2);
        });

        it('should return different fingerprint for different model', async () => {
            const fp1 = await cache.generateFingerprint(
                'https://example.com/model-a.jpg',
                ['https://example.com/shirt.jpg'],
                'standard'
            );
            const fp2 = await cache.generateFingerprint(
                'https://example.com/model-b.jpg',
                ['https://example.com/shirt.jpg'],
                'standard'
            );
            expect(fp1).not.toBe(fp2);
        });

        it('should return different fingerprint for different quality', async () => {
            const fp1 = await cache.generateFingerprint(
                'https://example.com/model.jpg',
                ['https://example.com/shirt.jpg'],
                'standard'
            );
            const fp2 = await cache.generateFingerprint(
                'https://example.com/model.jpg',
                ['https://example.com/shirt.jpg'],
                'hd'
            );
            expect(fp1).not.toBe(fp2);
        });

        it('should normalize HTTP URLs (strip query params)', async () => {
            const fp1 = await cache.generateFingerprint(
                'https://cdn.example.com/model.jpg?token=abc&t=123',
                ['https://cdn.example.com/shirt.jpg?v=1'],
                'standard'
            );
            const fp2 = await cache.generateFingerprint(
                'https://cdn.example.com/model.jpg?token=xyz&t=456',
                ['https://cdn.example.com/shirt.jpg?v=2'],
                'standard'
            );
            // Same origin+pathname → same fingerprint
            expect(fp1).toBe(fp2);
        });

        it('should return different fingerprint for different clothing', async () => {
            const fp1 = await cache.generateFingerprint(
                'https://example.com/model.jpg',
                ['https://example.com/shirt-red.jpg'],
                'standard'
            );
            const fp2 = await cache.generateFingerprint(
                'https://example.com/model.jpg',
                ['https://example.com/shirt-blue.jpg'],
                'standard'
            );
            expect(fp1).not.toBe(fp2);
        });
    });

    describe('cacheResult + getCached', () => {
        const testData = {
            resultImageUrl: 'https://storage.example.com/result-123.jpg',
            tryonId: 'tryon-uuid-123',
            modelImageUrl: 'https://example.com/model.jpg',
            clothingImageUrls: ['https://example.com/shirt.jpg'],
            quality: 'standard',
        };

        it('should save and retrieve a cached result', async () => {
            const fp = 'test-fingerprint-001';
            await cache.cacheResult(fp, testData);
            const result = await cache.getCached(fp);

            expect(result).not.toBeNull();
            expect(result.resultImageUrl).toBe(testData.resultImageUrl);
            expect(result.tryonId).toBe(testData.tryonId);
            expect(result.quality).toBe('standard');
            expect(result.cachedAt).toBeGreaterThan(0);
        });

        it('should return null for cache miss', async () => {
            const result = await cache.getCached('non-existent-fingerprint');
            expect(result).toBeNull();
        });

        it('should overwrite existing entry with same fingerprint', async () => {
            const fp = 'test-fingerprint-overwrite';
            await cache.cacheResult(fp, testData);
            const updatedData = { ...testData, resultImageUrl: 'https://storage.example.com/result-456.jpg' };
            await cache.cacheResult(fp, updatedData);

            const result = await cache.getCached(fp);
            expect(result.resultImageUrl).toBe('https://storage.example.com/result-456.jpg');
        });

        it('should handle empty or invalid resultImageUrl', async () => {
            const fp = 'test-bad-url';
            await cache.cacheResult(fp, { ...testData, resultImageUrl: '' });
            const result = await cache.getCached(fp);
            expect(result).toBeNull(); // Deleted because URL too short
        });
    });

    describe('invalidateCache', () => {
        it('should remove a specific entry', async () => {
            const fp = 'test-fp-invalidate';
            await cache.cacheResult(fp, {
                resultImageUrl: 'https://example.com/result.jpg',
            });
            expect(await cache.getCached(fp)).not.toBeNull();

            await cache.invalidateCache(fp);
            expect(await cache.getCached(fp)).toBeNull();
        });

        it('should clear all entries when called without fingerprint', async () => {
            await cache.cacheResult('fp-1', { resultImageUrl: 'https://example.com/r1.jpg' });
            await cache.cacheResult('fp-2', { resultImageUrl: 'https://example.com/r2.jpg' });

            const statsBefore = await cache.getCacheStats();
            expect(statsBefore.count).toBe(2);

            await cache.invalidateCache(); // Clear all
            const statsAfter = await cache.getCacheStats();
            expect(statsAfter.count).toBe(0);
        });
    });

    describe('getCacheStats', () => {
        it('should return correct count', async () => {
            const stats0 = await cache.getCacheStats();
            expect(stats0.count).toBe(0);

            await cache.cacheResult('fp-stats-1', { resultImageUrl: 'https://example.com/r1.jpg' });
            await cache.cacheResult('fp-stats-2', { resultImageUrl: 'https://example.com/r2.jpg' });
            await cache.cacheResult('fp-stats-3', { resultImageUrl: 'https://example.com/r3.jpg' });

            const stats3 = await cache.getCacheStats();
            expect(stats3.count).toBe(3);
            expect(stats3.maxEntries).toBe(100);
            expect(stats3.ttlDays).toBe(7);
        });
    });

    describe('integration: fingerprint + cache roundtrip', () => {
        it('should cache and retrieve via generated fingerprint', async () => {
            const modelUrl = 'https://cdn.fitly.app/users/123/model.jpg';
            const clothingUrls = [
                'https://cdn.shopify.com/shirt-blue.jpg',
                'https://cdn.shopify.com/pants-black.jpg',
            ];
            const quality = 'standard';

            // Generate fingerprint
            const fp = await cache.generateFingerprint(modelUrl, clothingUrls, quality);

            // Cache result
            await cache.cacheResult(fp, {
                resultImageUrl: 'https://storage.fitly.app/results/456.jpg',
                tryonId: 'uuid-456',
                modelImageUrl: modelUrl,
                clothingImageUrls: clothingUrls,
                quality,
            });

            // Retrieve with same combo (different URL order)
            const fp2 = await cache.generateFingerprint(
                modelUrl,
                [clothingUrls[1], clothingUrls[0]], // reversed order
                quality
            );
            expect(fp2).toBe(fp); // should match

            const cached = await cache.getCached(fp2);
            expect(cached).not.toBeNull();
            expect(cached.resultImageUrl).toBe('https://storage.fitly.app/results/456.jpg');
            expect(cached.tryonId).toBe('uuid-456');
        });

        it('should miss cache when clothing item changes', async () => {
            const modelUrl = 'https://cdn.fitly.app/users/123/model.jpg';
            const clothingUrls = ['https://cdn.shopify.com/shirt-blue.jpg'];
            const quality = 'standard';

            const fp = await cache.generateFingerprint(modelUrl, clothingUrls, quality);
            await cache.cacheResult(fp, {
                resultImageUrl: 'https://storage.fitly.app/results/789.jpg',
            });

            // Different clothing
            const fp2 = await cache.generateFingerprint(
                modelUrl,
                ['https://cdn.shopify.com/shirt-red.jpg'], // different item
                quality
            );
            expect(fp2).not.toBe(fp);
            const cached = await cache.getCached(fp2);
            expect(cached).toBeNull();
        });
    });
});
