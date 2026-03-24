/**
 * File: wardrobe_manager.test.js
 * Purpose: Unit tests for wardrobe_manager.js — add, get, tombstone filtering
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
const mockIsGuestMode = vi.fn();
vi.mock('../background/auth_state_manager.js', () => ({
    getAuthToken: (...args) => mockGetAuthToken(...args),
    isDemoMode: (...args) => mockIsDemoMode(...args),
    isGuestMode: (...args) => mockIsGuestMode(...args),
}));

// Mock debug_logger
vi.mock('../background/debug_logger.js', () => ({
    log: vi.fn(),
}));

// Mock supabase client
const mockFrom = vi.fn();
const mockSupabaseClient = {
    from: mockFrom,
};
vi.mock('../extension/config.js', () => ({
    supabase: {
        from: (...args) => mockFrom(...args),
    },
}));

import { handleAddToWardrobe, handleGetWardrobe } from '../background/wardrobe_manager.js';
import { demoState } from '../background/ENVIRONMENT_CONFIG.js';

describe('handleAddToWardrobe', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
        demoState.wardrobe = [];
        mockIsDemoMode.mockResolvedValue(false);
        mockIsGuestMode.mockResolvedValue(false);
    });

    it('blocks guest users from adding', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        mockIsGuestMode.mockResolvedValue(true);

        const result = await handleAddToWardrobe({
            image_url: 'https://img.com/shirt.jpg',
            category: 'top',
        });

        expect(result.success).toBe(false);
        expect(result.requireLogin).toBe(true);
    });

    it('adds item in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        mockIsGuestMode.mockResolvedValue(false);

        const result = await handleAddToWardrobe({
            image_url: 'https://img.com/shirt.jpg',
            name: 'Blue Shirt',
            category: 'top',
        });

        expect(result.success).toBe(true);
        expect(result.item.name).toBe('Blue Shirt');
        expect(result.item.image_url).toBe('https://img.com/shirt.jpg');
    });

    it('detects duplicates in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        mockIsGuestMode.mockResolvedValue(false);

        await chrome.storage.local.set({
            demo_wardrobe: [
                { id: 'w-1', image_url: 'https://img.com/shirt.jpg', name: 'Existing' }
            ],
            demo_data_initialized: true,
        });

        const result = await handleAddToWardrobe({
            image_url: 'https://img.com/shirt.jpg',
            category: 'top',
        });

        expect(result.success).toBe(true);
        expect(result.message).toContain('Đã có');
    });

    it('routes outfit category to handleSaveOutfit', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        mockIsGuestMode.mockResolvedValue(false);

        const result = await handleAddToWardrobe({
            image_url: 'https://img.com/outfit.jpg',
            category: 'outfit',
        });

        expect(result.savedAsOutfit).toBe(true);
    });

    it('adds to Supabase when authenticated', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');
        await chrome.storage.local.set({ user: { id: 'user-123' } });

        // Mock supabase.from('wardrobe_items').select().eq().maybeSingle()
        const mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
        const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
        const mockSelect1 = vi.fn().mockReturnValue({ eq: mockEq });

        // Mock supabase.from('wardrobe_items').insert().select().single()
        const mockSingle = vi.fn().mockResolvedValue({
            data: { id: 'db-w-1', image_url: 'https://img.com/new.jpg', name: 'New Item', category: 'top' },
            error: null,
        });
        const mockSelect2 = vi.fn().mockReturnValue({ single: mockSingle });
        const mockInsert = vi.fn().mockReturnValue({ select: mockSelect2 });

        let callCount = 0;
        mockFrom.mockImplementation(() => {
            callCount++;
            if (callCount === 1) {
                // First call: select for dedup check
                return { select: mockSelect1 };
            }
            // Second call: insert
            return { insert: mockInsert };
        });

        const result = await handleAddToWardrobe({
            image_url: 'https://img.com/new.jpg',
            name: 'New Item',
            category: 'top',
        });

        expect(result.success).toBe(true);
        expect(result.item.id).toBe('db-w-1');
    });
});

describe('handleGetWardrobe', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.resetMockStorage();
        demoState.wardrobe = [];
        mockIsDemoMode.mockResolvedValue(false);
        mockIsGuestMode.mockResolvedValue(false);
    });

    it('returns demo wardrobe in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        await chrome.storage.local.set({
            demo_wardrobe: [
                { id: 'w-1', image_url: 'https://img.com/1.jpg', category: 'top' },
                { id: 'w-2', image_url: 'https://img.com/2.jpg', category: 'bottom' },
            ],
            demo_data_initialized: true,
        });

        const result = await handleGetWardrobe();
        expect(result.success).toBe(true);
        expect(result.items).toHaveLength(2);
    });

    it('filters by category in demo mode', async () => {
        mockIsDemoMode.mockResolvedValue(true);
        await chrome.storage.local.set({
            demo_wardrobe: [
                { id: 'w-1', image_url: 'https://img.com/1.jpg', category: 'top' },
                { id: 'w-2', image_url: 'https://img.com/2.jpg', category: 'bottom' },
            ],
            demo_data_initialized: true,
        });

        const result = await handleGetWardrobe({ category: 'top' });
        expect(result.items).toHaveLength(1);
        expect(result.items[0].category).toBe('top');
    });

    it('returns local storage when not authenticated', async () => {
        mockGetAuthToken.mockResolvedValue(null);
        await chrome.storage.local.set({
            demo_wardrobe: [
                { id: 'w-local', image_url: 'https://img.com/local.jpg', category: 'top' }
            ],
        });

        const result = await handleGetWardrobe();
        expect(result.success).toBe(true);
        expect(result.items).toHaveLength(1);
    });

    it('fetches from Supabase when authenticated', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');

        const mockOrder = vi.fn().mockReturnThis();
        const mockEqQuery = vi.fn().mockReturnThis();
        const mockSelectQuery = vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({
                data: [
                    { id: 'db-1', image_url: 'https://img.com/db1.jpg', category: 'top', created_at: '2024-01-01' }
                ],
                error: null,
            }),
        });

        mockFrom.mockReturnValue({ select: mockSelectQuery });

        const result = await handleGetWardrobe();
        expect(result.success).toBe(true);
    });

    it('filters tombstoned URLs from cloud data', async () => {
        mockGetAuthToken.mockResolvedValue('test-token');

        mockFrom.mockReturnValue({
            select: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                    data: [
                        { id: 'db-1', image_url: 'https://img.com/keep.jpg', category: 'top' },
                        { id: 'db-2', image_url: 'https://img.com/deleted.jpg', category: 'top' },
                    ],
                    error: null,
                }),
            }),
        });

        await chrome.storage.local.set({
            fitly_deleted_wardrobe_urls: ['https://img.com/deleted.jpg'],
        });

        const result = await handleGetWardrobe();
        expect(result.success).toBe(true);
        expect(result.items).toHaveLength(1);
        expect(result.items[0].image_url).toBe('https://img.com/keep.jpg');
    });
});
