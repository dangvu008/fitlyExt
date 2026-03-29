/**
 * File: recent_clothing_manager.test.js
 * Purpose: Regression tests for deleting wardrobe-backed recent clothing items.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../background/ENVIRONMENT_CONFIG.js', () => ({
    demoState: { recentClothing: [] },
}));

const mockGetAuthToken = vi.fn();
vi.mock('../background/auth_state_manager.js', () => ({
    getAuthToken: (...args) => mockGetAuthToken(...args),
}));

vi.mock('../background/image_compressor.js', () => ({
    createThumbnailBase64: vi.fn(),
}));

vi.mock('../background/wardrobe_manager.js', () => ({
    handleAddToWardrobe: vi.fn(),
}));

const mockFrom = vi.fn();
vi.mock('../extension/config.js', () => ({
    supabase: {
        from: (...args) => mockFrom(...args),
    },
}));

import { handleDeleteRecentClothing } from '../background/recent_clothing_manager.js';

describe('handleDeleteRecentClothing', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
        mockGetAuthToken.mockResolvedValue('test-token');
    });

    it('deletes legacy truncated cached records by matching the original full data URL', async () => {
        const fullDataUrl = `data:image/png;base64,${'C'.repeat(1200)}`;
        const legacyTruncatedUrl = `${fullDataUrl.substring(0, 500)}...`;

        await chrome.storage.local.set({
            user: { id: 'user-123' },
            recent_clothing: [
                {
                    id: 'clothing-1',
                    imageUrl: fullDataUrl,
                    originalUrl: fullDataUrl,
                },
            ],
            demo_wardrobe: [],
        });

        const directMatchIn = vi.fn().mockResolvedValue({ data: [], error: null });
        const directMatchSelect = vi.fn().mockReturnValue({ in: directMatchIn });

        const legacyCachedEqStorage = vi.fn().mockResolvedValue({
            data: [
                { id: 'db-legacy-1', image_url: legacyTruncatedUrl, storage_type: 'cached' },
            ],
            error: null,
        });
        const legacyCachedEqUser = vi.fn().mockReturnValue({ eq: legacyCachedEqStorage });
        const legacyCachedSelect = vi.fn().mockReturnValue({ eq: legacyCachedEqUser });

        const deleteByIds = vi.fn().mockResolvedValue({ error: null });
        const deleteQuery = vi.fn().mockReturnValue({ in: deleteByIds });

        let callCount = 0;
        mockFrom.mockImplementation(() => {
            callCount += 1;
            if (callCount === 1) return { select: directMatchSelect };
            if (callCount === 2) return { select: legacyCachedSelect };
            return { delete: deleteQuery };
        });

        const result = await handleDeleteRecentClothing({
            clothingId: 'clothing-1',
            imageUrl: fullDataUrl,
        });

        expect(result.success).toBe(true);
        expect(result.dbDeleted).toBe(true);
        expect(deleteByIds).toHaveBeenCalledWith('id', ['db-legacy-1']);

        const storage = await chrome.storage.local.get([
            'recent_clothing',
            'fitly_deleted_wardrobe_urls',
        ]);
        expect(storage.recent_clothing).toEqual([]);
        expect(storage.fitly_deleted_wardrobe_urls).toContain(fullDataUrl);
    });
});
