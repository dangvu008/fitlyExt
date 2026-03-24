/**
 * File: mix_match_toggle.test.js
 * Purpose: Regression tests for mix-match toggle hydration and interaction ordering.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const moduleCode = readFileSync(
    join(__dirname, '..', 'sidebar', 'modules', 'manage_selected_clothing_items.js'),
    'utf-8'
);

function renderFixture() {
    document.body.innerHTML = `
        <button id="mix-match-toggle" type="button"></button>
        <div id="clothing-history-section" class="selection-section"></div>
        <div id="selected-items-bubbles" class="selected-items-bubbles"></div>
    `;
}

function loadModule() {
    const moduleFunction = new Function(moduleCode);
    moduleFunction();
}

describe('mix-match toggle regression', () => {
    beforeEach(() => {
        renderFixture();

        window.state = {
            mixMatchMode: false,
            selectedItems: [],
            clothingImage: null,
            clothingSourceUrl: null,
        };
        global.state = window.state;

        window.t = vi.fn(key => key);
        global.t = window.t;
        window.showToast = vi.fn();
        global.showToast = window.showToast;
        window.updateUI = vi.fn();
        global.updateUI = window.updateUI;
        window.renderClothingHistory = vi.fn();
        global.renderClothingHistory = window.renderClothingHistory;
        window.renderOutfitSlotsGrid = vi.fn();
        global.renderOutfitSlotsGrid = window.renderOutfitSlotsGrid;
        window.saveSelectedItems = vi.fn();
        global.saveSelectedItems = window.saveSelectedItems;

        loadModule();
    });

    afterEach(() => {
        document.body.innerHTML = '';
        delete global.chrome;
        delete window.chrome;
        vi.restoreAllMocks();
    });

    it('hydrates stored mix-match mode when no user interaction happens first', async () => {
        window.chrome = {
            storage: {
                local: {
                    get: vi.fn((keys, callback) => {
                        setTimeout(() => callback({ fitly_mix_match_mode: true }), 0);
                    }),
                    set: vi.fn((items, callback) => {
                        callback?.();
                    })
                }
            },
            runtime: {}
        };
        global.chrome = window.chrome;

        window.initMixMatchToggle();
        await new Promise(resolve => setTimeout(resolve, 10));

        expect(window.state.mixMatchMode).toBe(true);
        expect(document.getElementById('mix-match-toggle')?.classList.contains('active')).toBe(true);
        expect(document.getElementById('clothing-history-section')?.classList.contains('mix-match-hidden')).toBe(false);
    });

    it('does not let delayed storage hydration override the first user click', async () => {
        const persistedSet = vi.fn(() => Promise.resolve());
        window.chrome = {
            storage: {
                local: {
                    get: vi.fn((keys, callback) => {
                        setTimeout(() => callback({ fitly_mix_match_mode: false }), 20);
                    }),
                    set: vi.fn((items, callback) => {
                        persistedSet(items);
                        callback?.();
                    })
                }
            },
            runtime: {}
        };
        global.chrome = window.chrome;

        window.initMixMatchToggle();
        document.getElementById('mix-match-toggle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 40));

        expect(window.state.mixMatchMode).toBe(true);
        expect(document.getElementById('mix-match-toggle')?.classList.contains('active')).toBe(true);
        expect(document.getElementById('clothing-history-section')?.classList.contains('mix-match-hidden')).toBe(false);
        expect(persistedSet).toHaveBeenCalledWith({ fitly_mix_match_mode: true });
    });
});
