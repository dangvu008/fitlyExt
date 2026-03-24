/**
 * File: outfit_detail_page.test.js
 * Purpose: Regression tests for the outfit detail studio page.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const __dirname = dirname(fileURLToPath(import.meta.url));
const indexHtml = readFileSync(
    join(__dirname, '..', 'sidebar', 'index.html'),
    'utf-8'
);
const moduleCode = readFileSync(
    join(__dirname, '..', 'sidebar', 'modules', 'manage_outfit_detail.js'),
    'utf-8'
);

function mountSidebarDom() {
    const dom = new JSDOM(indexHtml);
    document.body.innerHTML = dom.window.document.body.innerHTML;
}

function loadModule() {
    const moduleFunction = new Function(moduleCode);
    moduleFunction();
}

describe('outfit detail studio', () => {
    beforeEach(async () => {
        mountSidebarDom();
        await chrome.storage.local.clear();
        chrome.runtime.sendMessage.mockReset();

        window.showToast = vi.fn();
        global.showToast = window.showToast;
        window.t = vi.fn(() => '');
        global.t = window.t;
        window.getTimeAgo = vi.fn(() => '2 giờ trước');
        global.getTimeAgo = window.getTimeAgo;
        window.patchAllOutfitRecord = vi.fn();
        global.patchAllOutfitRecord = window.patchAllOutfitRecord;
        window.renderCreatedOutfitsList = vi.fn();
        global.renderCreatedOutfitsList = window.renderCreatedOutfitsList;
        window.updateUI = vi.fn();
        global.updateUI = window.updateUI;
        window.deleteOutfit = vi.fn();
        global.deleteOutfit = window.deleteOutfit;
        window.showConfirmDialog = vi.fn(async () => true);
        global.showConfirmDialog = window.showConfirmDialog;
        window.fixBrokenImage = vi.fn();
        global.fixBrokenImage = window.fixBrokenImage;

        window.state = {
            modelImage: null,
            clothingImage: null,
            clothingSourceUrl: null,
            selectedItems: [],
        };
        global.state = window.state;

        loadModule();
    });

    afterEach(() => {
        document.body.innerHTML = '';
        vi.restoreAllMocks();
    });

    it('loads saved draft state and opens as a dedicated studio page', async () => {
        await chrome.storage.local.set({
            fitly_outfit_editor_drafts: {
                'outfit-1': {
                    ratio: '9:16',
                    activeTab: 'od-tool-filter',
                    bgKey: 'clay',
                    filterKey: 'vivid',
                    filterStrength: 48,
                    outfitName: 'Studio Save',
                    title: 'Layer Title',
                    hashtag: '#FactoryStyle',
                    sticker: '🔥',
                    updatedAt: Date.now(),
                },
            },
        });

        await window.openOutfitDetail({
            id: 'outfit-1',
            name: 'Factory Look',
            imageUrl: 'https://example.com/look.jpg',
            timestamp: Date.now(),
            source: 'ai',
        });

        expect(document.getElementById('outfit-detail-panel')?.classList.contains('hidden')).toBe(false);
        expect(document.getElementById('wardrobe-outfits-container')?.classList.contains('hidden')).toBe(true);
        expect(document.getElementById('od-outfit-name-input')?.value).toBe('Studio Save');
        expect(document.getElementById('od-main-text-input')?.value).toBe('Layer Title');
        expect(document.getElementById('od-hashtag-input')?.value).toBe('#FactoryStyle');
        expect(document.getElementById('od-source-badge')?.textContent).toBe('AI try-on');
        expect(document.getElementById('od-time-badge')?.textContent).toBe('2 giờ trước');
        expect(document.querySelector('.od-ratio-btn.active')?.getAttribute('data-ratio')).toBe('9:16');
        expect(document.querySelector('.od-bg-chip.active')?.getAttribute('data-bg-key')).toBe('pastel');
        expect(document.querySelector('.od-filter-chip.active')?.getAttribute('data-filter-key')).toBe('vivid');
        expect(document.querySelector('.od-sticker-chip.active')?.getAttribute('data-sticker-value')).toBe('🔥');
        expect(document.getElementById('od-layer-host')?.textContent).toContain('Layer Title');

        window.closeOutfitDetail();
        expect(document.getElementById('outfit-detail-panel')?.classList.contains('hidden')).toBe(true);
        expect(document.getElementById('wardrobe-outfits-container')?.classList.contains('hidden')).toBe(false);
    });

    it('persists draft changes and renames the underlying outfit', async () => {
        chrome.runtime.sendMessage.mockResolvedValue({ success: true });

        await window.openOutfitDetail({
            id: 'outfit-2',
            name: 'Daily Look',
            imageUrl: 'https://example.com/daily.jpg',
            timestamp: Date.now(),
            source: 'local',
        });

        const outfitNameInput = document.getElementById('od-outfit-name-input');
        const titleInput = document.getElementById('od-main-text-input');
        const hashtagInput = document.getElementById('od-hashtag-input');
        const ratioButton = document.querySelector('.od-ratio-btn[data-ratio="3:4"]');
        const bgButton = document.querySelector('.od-bg-chip[data-bg-key="forest"]');
        const stickerButton = document.querySelector('.od-sticker-chip[data-sticker-value]');
        const stickerValue = stickerButton?.getAttribute('data-sticker-value');

        outfitNameInput.value = 'Editorial Moss';
        outfitNameInput.dispatchEvent(new Event('input', { bubbles: true }));

        titleInput.value = 'Weekend Layer';
        titleInput.dispatchEvent(new Event('input', { bubbles: true }));

        hashtagInput.value = '#MossMood';
        hashtagInput.dispatchEvent(new Event('input', { bubbles: true }));

        ratioButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        bgButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        stickerButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));

        const saved = await window.odSaveChanges();
        const stored = await chrome.storage.local.get('fitly_outfit_editor_drafts');
        const draft = stored.fitly_outfit_editor_drafts?.['outfit-2'];

        expect(saved).toBe(true);
        expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
            type: 'RENAME_OUTFIT',
            data: { id: 'outfit-2', name: 'Editorial Moss' },
        });
        expect(Array.isArray(draft.layers)).toBe(true);
        expect(draft).toMatchObject({
            ratio: '3:4',
            bgKey: 'forest',
            outfitName: 'Editorial Moss',
            title: 'Weekend Layer',
            hashtag: '#MossMood',
            sticker: stickerValue,
        });
        expect(window.patchAllOutfitRecord).toHaveBeenCalledWith('outfit-2', { name: 'Editorial Moss' });
        expect(window.showToast).toHaveBeenCalledWith('Đã lưu studio outfit.', 'success');
        expect(document.getElementById('od-save-btn')?.textContent).toBe('Lưu');
    });
});
