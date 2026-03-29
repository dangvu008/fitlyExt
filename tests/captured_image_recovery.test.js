/**
 * File: captured_image_recovery.test.js
 * Purpose: Regression tests for validating captured clothing images before selection.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const moduleCode = readFileSync(
    join(__dirname, '..', 'sidebar', 'modules', 'message_listener.js'),
    'utf-8'
);

function loadModule() {
    delete window.handleIncomingCapturedClothingImage;
    window.eval(moduleCode);
}

describe('handleIncomingCapturedClothingImage', () => {
    beforeEach(() => {
        chrome.runtime.sendMessage.mockReset();
        chrome.runtime.sendMessage.mockResolvedValue({ success: true });

        window.state = {
            selectedItems: [],
            selectedCategory: 'top',
            activePopups: [],
        };
        global.state = window.state;

        window.t = vi.fn((key) => key === 'captured_item' ? 'Captured item' : key);
        global.t = window.t;
        window.getCategoryLabel = vi.fn(() => 'Top');
        global.getCategoryLabel = window.getCategoryLabel;
        window.toggleClothingSelection = vi.fn();
        global.toggleClothingSelection = window.toggleClothingSelection;
        window.showToast = vi.fn();
        global.showToast = window.showToast;
        window.checkAuthState = vi.fn();
        global.checkAuthState = window.checkAuthState;
        window.renderResultThumbnails = vi.fn();
        global.renderResultThumbnails = window.renderResultThumbnails;
        window.loadRecentClothing = vi.fn();
        global.loadRecentClothing = window.loadRecentClothing;
        window.showAuthSection = vi.fn();
        global.showAuthSection = window.showAuthSection;
        window.checkPendingClothingImage = vi.fn();
        global.checkPendingClothingImage = window.checkPendingClothingImage;
        window.openAddWardrobeModal = vi.fn();
        global.openAddWardrobeModal = window.openAddWardrobeModal;

        window.resolveUsableImageForSidebar = vi.fn();
        window.showImageErrorModal = vi.fn();
        window.startRegionCaptureSelection = vi.fn();
        loadModule();
    });

    afterEach(() => {
        delete window.handleIncomingCapturedClothingImage;
        vi.restoreAllMocks();
    });

    it('adds the captured item immediately when the sidebar can render it', async () => {
        window.resolveUsableImageForSidebar.mockResolvedValue({
            ok: true,
            displayUrl: 'data:image/jpeg;base64,proxied-image',
            via: 'proxy',
        });

        const result = await window.handleIncomingCapturedClothingImage({
            imageUrl: 'https://cdn.example.com/item.jpg',
            originalUrl: 'https://cdn.example.com/item.jpg',
            sourceUrl: 'https://shop.example.com/products/1',
            saveToHistory: true,
            trackRecentCapture: true,
        });

        expect(result.success).toBe(true);
        expect(window.showImageErrorModal).not.toHaveBeenCalled();
        expect(window.toggleClothingSelection).toHaveBeenCalledWith(expect.objectContaining({
            imageUrl: 'data:image/jpeg;base64,proxied-image',
            originalUrl: 'https://cdn.example.com/item.jpg',
            _originalUrl: 'https://cdn.example.com/item.jpg',
            sourceUrl: 'https://shop.example.com/products/1',
            category: 'top',
        }));
        expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
            type: 'SAVE_RECENT_CLOTHING',
            data: expect.objectContaining({
                imageUrl: 'https://cdn.example.com/item.jpg',
                originalUrl: 'https://cdn.example.com/item.jpg',
                sourceUrl: 'https://shop.example.com/products/1',
            })
        });
        expect(window.state._lastCapturedUrl).toBe('https://cdn.example.com/item.jpg');
    });

    it('shows recovery actions instead of auto-selecting when the captured image is not renderable', async () => {
        window.resolveUsableImageForSidebar.mockResolvedValue({
            ok: false,
            displayUrl: 'https://cdn.example.com/blocked.jpg',
            reason: 'error',
            via: 'direct',
        });

        const result = await window.handleIncomingCapturedClothingImage({
            imageUrl: 'https://cdn.example.com/blocked.jpg',
            originalUrl: 'https://cdn.example.com/blocked.jpg',
            sourceUrl: 'https://shop.example.com/products/blocked',
            saveToHistory: true,
            trackRecentCapture: true,
        });

        expect(result.success).toBe(false);
        expect(result.requiresManualRecovery).toBe(true);
        expect(window.toggleClothingSelection).not.toHaveBeenCalled();
        expect(window.showImageErrorModal).toHaveBeenCalledTimes(1);

        const [, modalOptions] = window.showImageErrorModal.mock.calls[0];
        const useAnywayAction = modalOptions.actions.find((action) => action.action === 'use-anyway');
        expect(useAnywayAction).toBeTruthy();

        useAnywayAction.onClick();

        expect(window.toggleClothingSelection).toHaveBeenCalledWith(expect.objectContaining({
            imageUrl: 'https://cdn.example.com/blocked.jpg',
            originalUrl: 'https://cdn.example.com/blocked.jpg',
            _originalUrl: 'https://cdn.example.com/blocked.jpg',
        }));
        expect(window.showToast).toHaveBeenCalledWith(
            'Ảnh đã được thêm, nhưng nếu preview bị lỗi hãy dùng Chọn vùng để lấy ảnh ổn định hơn.',
            'warning'
        );
        expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
            type: 'SAVE_RECENT_CLOTHING',
            data: expect.objectContaining({
                imageUrl: 'https://cdn.example.com/blocked.jpg',
                originalUrl: 'https://cdn.example.com/blocked.jpg',
            })
        });
    });
});
