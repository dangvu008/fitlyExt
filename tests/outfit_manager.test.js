/**
 * File: outfit_manager.test.js
 * Purpose: Unit tests for outfit_manager.js — save, get, delete, restore, dedup
 * Layer: Testing
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock ENVIRONMENT_CONFIG
vi.mock('../background/ENVIRONMENT_CONFIG.js', () => ({
    MOCK_USER: { id: 'mock-user-123' },
    demoState: { outfits: [], gemsBalance: 100, wardrobe: [] },
    SUPABASE_AUTH_KEY: 'test-anon-key',
    SUPABASE_AUTH_URL: 'https://test.supabase.co',
}));

// Mock auth_state_manager
const mockGetAuthToken = vi.fn();
const mockIsDemoMode = vi.fn();
vi.mock('../background/auth_state_manager.js', () => ({
    getAuthToken: (...args) => mockGetAuthToken(...args),
    isDemoMode: (...args) => mockIsDemoMode(...args),
}));

// Mock debug_logger
vi.mock('../background/debug_logger.js', () => ({
    log: vi.fn(),
}));

// Mock global fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

import {
    handleSaveOutfit,
    handleGetOutfits,
    handleGetTryonHistory,
    handleDeleteOutfit,
    handleRestoreOutfit,
    handlePermanentDeleteOutfit,
} from '../background/outfit_manager.js';

import { demoState } from '../background/ENVIRONMENT_CONFIG.js';

describe('handleSaveOutfit', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
        demoState.outfits = [];
        mockIsDemoMode.mockResolvedValue(false);
    });

    it('saves outfit to local storage in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);

        const result = await handleSaveOutfit({
            result_image_url: 'https://img.com/outfit1.jpg',
            name: 'Test Outfit',
        });

        expect(result.success).toBe(true);
        expect(result.outfit.name).toBe('Test Outfit');
        expect(result.outfit.result_image_url).toBe('https://img.com/outfit1.jpg');
        expect(demoState.outfits).toHaveLength(1);
    });

    it('detects duplicates in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);

        await handleSaveOutfit({ result_image_url: 'https://img.com/outfit1.jpg' });
        const result = await handleSaveOutfit({ result_image_url: 'https://img.com/outfit1.jpg' });

        expect(result.success).toBe(true);
        expect(result.duplicate).toBe(true);
    });

    it('saves to Supabase when authenticated', async () => {
        // Create a fake JWT with sub claim
        const payload = btoa(JSON.stringify({ sub: 'user-abc', exp: 9999999999 }));
        const fakeJwt = `header.${payload}.signature`;
        mockGetAuthToken.mockResolvedValue(fakeJwt);

        // Mock dedup check (no existing)
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve([]),
        });

        // Mock INSERT
        mockFetch.mockResolvedValueOnce({
            ok: true,
            json: () => Promise.resolve([{
                id: 'outfit-cloud-1',
                name: 'Cloud Outfit',
                result_image_url: 'https://img.com/cloud.jpg',
                created_at: '2024-01-01',
            }]),
        });

        const result = await handleSaveOutfit({
            result_image_url: 'https://img.com/cloud.jpg',
            name: 'Cloud Outfit',
        });

        expect(result.success).toBe(true);
        expect(result.outfit.id).toBe('outfit-cloud-1');
    });

    it('falls back to local storage when Supabase fails', async () => {
        mockGetAuthToken.mockResolvedValue(null);

        const result = await handleSaveOutfit({
            result_image_url: 'https://img.com/local.jpg',
            name: 'Local Outfit',
        });

        expect(result.success).toBe(true);
        expect(result.savedLocally).toBe(true);
        expect(result.outfit.id).toMatch(/^outfit-local-/);
    });

    it('skips saving tombstoned result URLs', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        await chrome.storage.local.set({
            fitly_deleted_outfit_urls: ['https://img.com/deleted.jpg'],
        });

        const result = await handleSaveOutfit({
            result_image_url: 'https://img.com/deleted.jpg?token=abc',
            name: 'Deleted Outfit',
        });

        expect(result.success).toBe(true);
        expect(result.skippedDeleted).toBe(true);
        expect(mockFetch).not.toHaveBeenCalled();
    });
});

describe('handleGetOutfits', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
        demoState.outfits = [];
        mockIsDemoMode.mockResolvedValue(false);
    });

    it('returns demo outfits in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        demoState.outfits = [
            { id: 'demo-1', result_image_url: 'https://img.com/1.jpg', created_at: '2024-01-01' }
        ];

        const result = await handleGetOutfits();
        expect(result.success).toBe(true);
        expect(result.outfits).toHaveLength(1);
    });

    it('fetches from Supabase when authenticated', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');

        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([
                { id: 'cloud-1', result_image_url: 'https://img.com/c1.jpg', created_at: '2024-01-02' },
                { id: 'cloud-2', result_image_url: 'https://img.com/c2.jpg', created_at: '2024-01-01' },
            ]),
        });

        const result = await handleGetOutfits({ limit: 10 });
        expect(result.success).toBe(true);
        expect(result.outfits).toHaveLength(2);
    });

    it('filters tombstoned URLs from cloud outfits', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        await chrome.storage.local.set({
            fitly_deleted_outfit_urls: ['https://img.com/c1.jpg'],
        });

        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([
                { id: 'cloud-1', result_image_url: 'https://img.com/c1.jpg?token=abc', created_at: '2024-01-02' },
                { id: 'cloud-2', result_image_url: 'https://img.com/c2.jpg', created_at: '2024-01-01' },
            ]),
        });

        const result = await handleGetOutfits({ limit: 10 });
        expect(result.success).toBe(true);
        expect(result.outfits).toHaveLength(1);
        expect(result.outfits[0].id).toBe('cloud-2');
    });

    it('falls back to local storage on fetch error', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        mockFetch.mockRejectedValue(new Error('Network error'));

        // Put some outfits in local storage
        await chrome.storage.local.set({
            fitly_saved_outfits: [
                { id: 'local-1', result_image_url: 'https://img.com/l1.jpg', created_at: '2024-01-01' }
            ]
        });

        const result = await handleGetOutfits();
        expect(result.success).toBe(true);
        expect(result.outfits).toHaveLength(1);
    });

    it('respects limit parameter', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        demoState.outfits = Array.from({ length: 10 }, (_, i) => ({
            id: `demo-${i}`,
            result_image_url: `https://img.com/${i}.jpg`,
            created_at: new Date(2024, 0, i + 1).toISOString(),
        }));

        const result = await handleGetOutfits({ limit: 3 });
        expect(result.outfits).toHaveLength(3);
    });

    it('filters out tombstoned IDs in local fallback', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        mockFetch.mockRejectedValue(new Error('offline'));

        await chrome.storage.local.set({
            fitly_saved_outfits: [
                { id: 'outfit-1', result_image_url: 'https://img.com/1.jpg', created_at: '2024-01-01' },
                { id: 'outfit-2', result_image_url: 'https://img.com/2.jpg', created_at: '2024-01-02' },
            ],
            fitly_deleted_outfit_ids: ['outfit-1'],
        });

        const result = await handleGetOutfits();
        expect(result.outfits).toHaveLength(1);
        expect(result.outfits[0].id).toBe('outfit-2');
    });
});

describe('handleDeleteOutfit', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
        demoState.outfits = [];
        mockIsDemoMode.mockResolvedValue(false);
    });

    it('returns error when no ID provided', async () => {
        const result = await handleDeleteOutfit({});
        expect(result.success).toBe(false);
        expect(result.error).toBe('MISSING_OUTFIT_ID');
    });

    it('removes outfit in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        demoState.outfits = [
            { id: 'demo-1', result_image_url: 'https://img.com/1.jpg' }
        ];

        const result = await handleDeleteOutfit({ id: 'demo-1' });
        expect(result.success).toBe(true);
        expect(demoState.outfits).toHaveLength(0);
    });

    it('soft-deletes on Supabase when authenticated', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([{ id: 'outfit-1', deleted_at: '2024-01-01' }]),
        });

        const result = await handleDeleteOutfit({ id: 'outfit-1' });
        expect(result.success).toBe(true);
    });

    it('persists tombstone ID for resurrection prevention', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([{ id: 'outfit-1' }]),
        });

        await handleDeleteOutfit({ id: 'outfit-1' });

        const storage = await chrome.storage.local.get('fitly_deleted_outfit_ids');
        expect(storage.fitly_deleted_outfit_ids).toContain('outfit-1');
    });

    it('resolves and deletes saved outfit by tryonHistoryId when sidebar sends local result id', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        await chrome.storage.local.set({
            fitly_saved_outfits: [
                {
                    id: 'outfit-cloud-1',
                    tryon_history_id: 'history-1',
                    result_image_url: 'https://img.com/result.jpg',
                    created_at: '2024-01-01',
                }
            ]
        });

        mockFetch
            .mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve([]),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve([{ id: 'outfit-cloud-1', deleted_at: '2024-01-01' }]),
            });

        const result = await handleDeleteOutfit({
            id: 'local-result-1',
            tryonHistoryId: 'history-1',
            imageUrl: 'https://img.com/result.jpg?token=abc',
        });

        expect(result.success).toBe(true);
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(mockFetch.mock.calls[1][0]).toContain('tryon_history_id=eq.history-1');

        const storage = await chrome.storage.local.get(['fitly_saved_outfits', 'fitly_deleted_outfit_ids']);
        expect(storage.fitly_saved_outfits).toEqual([]);
        expect(storage.fitly_deleted_outfit_ids).toContain('local-result-1');
        expect(storage.fitly_deleted_outfit_ids).toContain('history-1');
        expect(storage.fitly_deleted_outfit_ids).toContain('outfit-cloud-1');
    });
});

describe('handleGetTryonHistory', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
        mockIsDemoMode.mockResolvedValue(false);
    });

    it('returns empty history in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        const result = await handleGetTryonHistory();
        expect(result.success).toBe(true);
        expect(result.history).toEqual([]);
    });

    it('returns error when not authenticated', async () => {
        mockGetAuthToken.mockResolvedValue(null);
        const result = await handleGetTryonHistory();
        expect(result.success).toBe(false);
    });

    it('fetches history from Supabase', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([
                { id: 'h-1', result_image_url: 'https://img.com/h1.jpg', status: 'completed', created_at: '2024-01-01' }
            ]),
        });

        const result = await handleGetTryonHistory();
        expect(result.success).toBe(true);
        expect(result.history).toHaveLength(1);
    });

    it('filters tombstoned history items', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([
                { id: 'h-1', result_image_url: 'https://img.com/h1.jpg', created_at: '2024-01-01' },
                { id: 'h-2', result_image_url: 'https://img.com/h2.jpg', created_at: '2024-01-02' },
            ]),
        });

        await chrome.storage.local.set({
            fitly_deleted_outfit_ids: ['h-1'],
        });

        const result = await handleGetTryonHistory();
        expect(result.history).toHaveLength(1);
        expect(result.history[0].id).toBe('h-2');
    });
});

describe('handleRestoreOutfit', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockIsDemoMode.mockResolvedValue(false);
    });

    it('returns error when no ID', async () => {
        const result = await handleRestoreOutfit({});
        expect(result.success).toBe(false);
    });

    it('restores outfit via Supabase PATCH', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([{ id: 'outfit-1', deleted_at: null }]),
        });

        const result = await handleRestoreOutfit({ id: 'outfit-1' });
        expect(result.success).toBe(true);

        // Verify PATCH was called with deleted_at: null
        const fetchCall = mockFetch.mock.calls[0];
        const body = JSON.parse(fetchCall[1].body);
        expect(body.deleted_at).toBeNull();
    });
});

describe('handlePermanentDeleteOutfit', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockIsDemoMode.mockResolvedValue(false);
    });

    it('returns error when no ID', async () => {
        const result = await handlePermanentDeleteOutfit({});
        expect(result.success).toBe(false);
    });

    it('permanently deletes via Supabase DELETE', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        mockFetch.mockResolvedValue({ ok: true });

        const result = await handlePermanentDeleteOutfit({ id: 'outfit-1' });
        expect(result.success).toBe(true);

        // Verify DELETE was called
        const fetchCall = mockFetch.mock.calls[0];
        expect(fetchCall[1].method).toBe('DELETE');
    });
});
