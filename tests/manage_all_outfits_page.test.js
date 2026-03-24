/**
 * File: manage_all_outfits_page.test.js
 * Purpose: Regression tests for the All Outfits grid context menu.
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
    join(__dirname, '..', 'sidebar', 'modules', 'manage_all_outfits_page.js'),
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

describe('all outfits context menu', () => {
    beforeEach(() => {
        mountSidebarDom();
        window.t = vi.fn(() => '');
        global.t = window.t;
        window.state = { results: [] };
        global.state = window.state;

        loadModule();
    });

    afterEach(() => {
        document.body.innerHTML = '';
        const menu = document.getElementById('ao-context-menu');
        menu?.remove();
        vi.restoreAllMocks();
    });

    it('shows only edit and delete actions in the more menu', () => {
        window.showOutfitContextMenu({ clientX: 120, clientY: 180 }, 'outfit-1');

        const items = [...document.querySelectorAll('#ao-context-menu .ao-ctx-item')];
        const actions = items.map((item) => item.getAttribute('data-action'));
        const labels = items.map((item) => item.textContent.replace(/\s+/g, ' ').trim());

        expect(actions).toEqual(['edit', 'delete']);
        expect(labels).toEqual(['edit Chỉnh sửa', 'delete Chuyển vào thùng rác']);
        expect(labels.join(' ')).not.toContain('Thử lại');
        expect(labels.join(' ')).not.toContain('Tải về');
    });
});
