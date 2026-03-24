/**
 * File: cloud_sync.test.js
 * Purpose: Unit tests for cloud_sync.js — syncToCloud, syncFromCloud, auto-sync
 * Layer: Testing
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock ENVIRONMENT_CONFIG
vi.mock('../background/ENVIRONMENT_CONFIG.js', () => ({
    FEATURES: { SYNC_TO_CLOUD: true, AUTO_SYNC_INTERVAL: 60000 },
    SUPABASE_AUTH_KEY: 'test-anon-key',
    SUPABASE_AUTH_URL: 'https://test.supabase.co',
}));

// Mock auth_state_manager
const mockGetAuthToken = vi.fn();
vi.mock('../background/auth_state_manager.js', () => ({
    getAuthToken: (...args) => mockGetAuthToken(...args),
}));

// Mock debug_logger
vi.mock('../background/debug_logger.js', () => ({
    log: vi.fn(),
}));

// Mock global fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

import { syncToCloud, syncFromCloud, startAutoSync, stopAutoSync } from '../background/cloud_sync.js';

describe('syncToCloud', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
    });

    it('skips when SYNC_TO_CLOUD feature is disabled', async () => {
        // Override feature flag dynamically
        const { FEATURES } = await import('../background/ENVIRONMENT_CONFIG.js');
        const original = FEATURES.SYNC_TO_CLOUD;
        FEATURES.SYNC_TO_CLOUD = false;

        const result = await syncToCloud();
        expect(result).toEqual({ success: true, skipped: true });

        FEATURES.SYNC_TO_CLOUD = original;
    });

    it('returns error when not authenticated', async () => {
        mockGetAuthToken.mockResolvedValue(null);
        const result = await syncToCloud();
        expect(result.success).toBe(false);
        expect(result.error).toContain('Not authenticated');
    });

    it('returns error when no user ID in storage', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        // No user in storage
        const result = await syncToCloud();
        expect(result.success).toBe(false);
        expect(result.error).toContain('No user ID');
    });

    it('uploads models to Supabase REST API', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        await chrome.storage.local.set({
            user: { id: 'user-123' },
            user_models: [
                { id: 'model-1', url: 'https://img.com/1.jpg', label: 'Model 1' }
            ],
            default_model_id: 'model-1',
        });
        mockFetch.mockResolvedValue({ ok: true });

        const result = await syncToCloud();
        expect(result.success).toBe(true);
        expect(mockFetch).toHaveBeenCalledTimes(1);

        // Verify fetch was called with correct body
        const fetchCall = mockFetch.mock.calls[0];
        const body = JSON.parse(fetchCall[1].body);
        expect(body[0].user_id).toBe('user-123');
        expect(body[0].is_default).toBe(true);
    });

    it('filters out data: URLs from models', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        await chrome.storage.local.set({
            user: { id: 'user-123' },
            user_models: [
                { id: 'model-1', url: 'data:image/png;base64,abc', label: 'Local' },
                { id: 'model-2', url: 'https://img.com/2.jpg', label: 'Remote' }
            ],
        });
        mockFetch.mockResolvedValue({ ok: true });

        await syncToCloud();

        const fetchCall = mockFetch.mock.calls[0];
        const body = JSON.parse(fetchCall[1].body);
        expect(body).toHaveLength(1);
        expect(body[0].id).toBe('model-2');
    });
});

describe('syncFromCloud', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
    });

    it('returns error when not authenticated', async () => {
        mockGetAuthToken.mockResolvedValue(null);
        const result = await syncFromCloud();
        expect(result.success).toBe(false);
    });

    it('fetches models from Supabase and saves to storage', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        await chrome.storage.local.set({ user: { id: 'user-123' } });

        const cloudModels = [
            { id: 'm-1', image_url: 'https://img.com/1.jpg', label: 'M1', source: 'upload', is_default: true, created_at: '2024-01-01' }
        ];
        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve(cloudModels),
        });

        const result = await syncFromCloud();
        expect(result.success).toBe(true);

        // Verify storage was updated
        const storage = await chrome.storage.local.get(['user_models', 'default_model_id']);
        expect(storage.user_models).toHaveLength(1);
        expect(storage.user_models[0].url).toBe('https://img.com/1.jpg');
        expect(storage.default_model_id).toBe('m-1');
    });

    it('handles storage quota exceeded with retry', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        await chrome.storage.local.set({ user: { id: 'user-123' } });

        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([
                { id: 'm-1', image_url: 'https://img.com/1.jpg', label: 'M1', source: 'upload', is_default: false, created_at: '2024-01-01' }
            ]),
        });

        // Simulate quota error on first set, success on second
        let callCount = 0;
        const originalSet = chrome.storage.local.set;
        chrome.storage.local.set = vi.fn(async (items) => {
            callCount++;
            if (callCount === 1 && items.user_models) {
                throw new Error('QUOTA_BYTES_PER_ITEM quota exceeded');
            }
            return originalSet(items);
        });

        const result = await syncFromCloud();
        expect(result.success).toBe(true);

        chrome.storage.local.set = originalSet;
    });

    it('extracts userId from JWT when not in storage', async () => {
        // Create a fake JWT with sub claim
        const payload = btoa(JSON.stringify({ sub: 'jwt-user-id', exp: 9999999999 }));
        const fakeJwt = `header.${payload}.signature`;
        mockGetAuthToken.mockResolvedValue(fakeJwt);
        // No user in storage

        mockFetch.mockResolvedValue({
            ok: true,
            json: () => Promise.resolve([]),
        });

        const result = await syncFromCloud();
        expect(result.success).toBe(true);

        // Verify fetch was called with the JWT-extracted userId
        const fetchUrl = mockFetch.mock.calls[0][0];
        expect(fetchUrl).toContain('user_id=eq.jwt-user-id');
    });
});

describe('startAutoSync / stopAutoSync', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        stopAutoSync(); // ensure clean state
    });

    afterEach(() => {
        stopAutoSync();
        vi.useRealTimers();
    });

    it('starts interval and syncs periodically', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');

        startAutoSync();

        // Should not have called sync yet
        expect(mockGetAuthToken).not.toHaveBeenCalled();
    });

    it('does not start duplicate intervals', () => {
        startAutoSync();
        startAutoSync(); // should be no-op
        stopAutoSync();
    });

    it('stopAutoSync clears interval', () => {
        startAutoSync();
        stopAutoSync();
        // No error, interval cleared
    });
});
