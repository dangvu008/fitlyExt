/**
 * File: image_picker_mode.js
 * Purpose: Cho phép user chọn ảnh bất kỳ trên trang để thử đồ — hoạt động trên MỌI trang web
 * Layer: Content Script / UI Overlay
 * Domain: Image Selection → [try-on flow]
 *
 * Data Contract:
 * - Input:  Message 'START_IMAGE_SELECTION' từ popup hoặc service worker
 * - Output: Gửi 'CONTEXT_TRYON_IMAGE' với ảnh user chọn → mở sidebar + try on
 *
 * Flow:
 * 1. Kích hoạt pick mode — overlay nhẹ + highlight ảnh khi hover
 * 2. User click ảnh → gửi CONTEXT_TRYON_IMAGE → mở sidebar
 * 3. ESC hoặc click overlay (không phải ảnh) → thoát pick mode
 *
 * Security: Shadow DOM mode: 'closed' — isolation hoàn toàn.
 * Edge Cases: iframes, SVG images, background-images, lazy-loaded src.
 */

(function () {
    'use strict';

    // Tránh inject nhiều lần
    if (window.__fitlyPickerActive) return;
    window.__fitlyPickerActive = true;

    const MIN_IMG_SIZE = 80;

    // ==========================================
    // SHADOW DOM OVERLAY
    // ==========================================

    const host = document.createElement('div');
    host.setAttribute('data-fitly-picker-host', '1');
    host.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:2147483646;pointer-events:none;';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
        :host {
            all: initial !important;
        }
        .fitly-picker-overlay {
            position: fixed;
            top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0, 0, 0, 0.25);
            z-index: 2147483646;
            pointer-events: all;
            cursor: crosshair;
        }
        .fitly-picker-banner {
            position: fixed;
            top: 16px;
            left: 50%;
            transform: translateX(-50%);
            background: linear-gradient(135deg, #7c3aed, #db2777);
            color: white;
            padding: 10px 24px;
            border-radius: 24px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            font-size: 14px;
            font-weight: 600;
            box-shadow: 0 4px 20px rgba(124, 58, 237, 0.5);
            z-index: 2147483647;
            pointer-events: none;
            display: flex;
            align-items: center;
            gap: 8px;
            white-space: nowrap;
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            animation: fitly-slide-down 0.3s ease;
        }
        @keyframes fitly-slide-down {
            from { opacity: 0; transform: translateX(-50%) translateY(-20px); }
            to   { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
        .fitly-picker-banner kbd {
            background: rgba(255,255,255,0.2);
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 12px;
            font-family: inherit;
        }
    `;
    shadow.appendChild(style);

    // Overlay background
    const overlay = document.createElement('div');
    overlay.className = 'fitly-picker-overlay';
    shadow.appendChild(overlay);

    // Banner instruction
    const banner = document.createElement('div');
    banner.className = 'fitly-picker-banner';
    banner.innerHTML = '👗 Click vào ảnh quần áo để thử đồ — <kbd>ESC</kbd> để huỷ';
    shadow.appendChild(banner);

    // ==========================================
    // HIGHLIGHT LOGIC — Runs on real DOM (outside shadow)
    // ==========================================

    let currentHighlight = null;
    let highlightOutline = null;

    function createHighlightOutline() {
        if (highlightOutline) return highlightOutline;
        highlightOutline = document.createElement('div');
        highlightOutline.setAttribute('data-fitly-highlight', '1');
        highlightOutline.style.cssText = `
            position: fixed;
            pointer-events: none;
            border: 3px solid #7c3aed;
            border-radius: 8px;
            box-shadow: 0 0 0 2px rgba(124, 58, 237, 0.3), 0 4px 16px rgba(124, 58, 237, 0.4);
            z-index: 2147483647;
            transition: all 0.15s ease;
            display: none;
        `;
        document.body.appendChild(highlightOutline);
        return highlightOutline;
    }

    function highlightElement(el) {
        if (!el || el === currentHighlight) return;
        currentHighlight = el;
        const outline = createHighlightOutline();
        const rect = el.getBoundingClientRect();
        outline.style.top = rect.top - 3 + 'px';
        outline.style.left = rect.left - 3 + 'px';
        outline.style.width = rect.width + 6 + 'px';
        outline.style.height = rect.height + 6 + 'px';
        outline.style.display = 'block';
    }

    function clearHighlight() {
        currentHighlight = null;
        if (highlightOutline) {
            highlightOutline.style.display = 'none';
        }
    }

    // ==========================================
    // IMAGE DETECTION — Find clickable image under cursor
    // ==========================================

    function getImageUrl(el) {
        if (!el) return null;

        // Direct <img>
        if (el.tagName === 'IMG') {
            const lazySrc = el.dataset.src || el.dataset.lazySrc || el.dataset.lazy || el.dataset.original || '';
            if (lazySrc && lazySrc.startsWith('http')) return lazySrc;
            const src = el.currentSrc || el.src || '';
            if (src && src.startsWith('http')) return src;
            if (src && src.startsWith('//')) return 'https:' + src;
        }

        // Background-image
        try {
            const bg = window.getComputedStyle(el).backgroundImage;
            if (bg && bg !== 'none') {
                const match = bg.match(/url\(["']?([^"')]+)["']?\)/);
                if (match && match[1].startsWith('http')) return match[1];
            }
        } catch (e) { /* skip */ }

        return null;
    }

    function findImageAtPoint(x, y) {
        // Temporarily make overlay non-blocking to hit-test real DOM
        overlay.style.pointerEvents = 'none';
        const el = document.elementFromPoint(x, y);
        overlay.style.pointerEvents = 'all';

        if (!el) return null;

        // Check if it's an image (or parent is)
        let target = el;

        // Direct img
        if (target.tagName === 'IMG') {
            const rect = target.getBoundingClientRect();
            if (rect.width >= MIN_IMG_SIZE && rect.height >= MIN_IMG_SIZE) {
                return target;
            }
        }

        // Check if inside a picture/figure/a that contains an img
        const img = target.querySelector?.('img') || target.closest?.('picture, figure, a')?.querySelector('img');
        if (img) {
            const rect = img.getBoundingClientRect();
            if (rect.width >= MIN_IMG_SIZE && rect.height >= MIN_IMG_SIZE) {
                return img;
            }
        }

        // Check if element itself has a background image
        const bgUrl = getImageUrl(target);
        if (bgUrl) {
            const rect = target.getBoundingClientRect();
            if (rect.width >= MIN_IMG_SIZE && rect.height >= MIN_IMG_SIZE) {
                return target;
            }
        }

        return null;
    }

    // ==========================================
    // EVENT HANDLERS
    // ==========================================

    function onMouseMove(e) {
        const imgEl = findImageAtPoint(e.clientX, e.clientY);
        if (imgEl) {
            highlightElement(imgEl);
            overlay.style.cursor = 'pointer';
        } else {
            clearHighlight();
            overlay.style.cursor = 'crosshair';
        }
    }

    function onMouseClick(e) {
        e.preventDefault();
        e.stopPropagation();

        const imgEl = findImageAtPoint(e.clientX, e.clientY);
        if (!imgEl) {
            // Click outside image → exit pick mode
            cleanup();
            return;
        }

        const imageUrl = getImageUrl(imgEl);
        if (!imageUrl) {
            cleanup();
            return;
        }

        // Send try-on request
        try {
            chrome.runtime.sendMessage({
                type: 'CONTEXT_TRYON_IMAGE',
                data: {
                    srcUrl: imageUrl,
                    pageUrl: window.location.href,
                }
            });
        } catch (err) {
            console.warn('[Fitly Picker] Failed to send message:', err);
        }

        cleanup();
    }

    function onKeyDown(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            cleanup();
        }
    }

    // ==========================================
    // SETUP & CLEANUP
    // ==========================================

    function cleanup() {
        overlay.removeEventListener('mousemove', onMouseMove);
        overlay.removeEventListener('click', onMouseClick);
        document.removeEventListener('keydown', onKeyDown, true);

        clearHighlight();
        if (highlightOutline) {
            highlightOutline.remove();
            highlightOutline = null;
        }

        host.remove();
        window.__fitlyPickerActive = false;
    }

    // Bind events
    overlay.addEventListener('mousemove', onMouseMove);
    overlay.addEventListener('click', onMouseClick);
    document.addEventListener('keydown', onKeyDown, true);

    // Auto-cleanup after 60 seconds (safety net)
    setTimeout(() => {
        if (window.__fitlyPickerActive) {
            cleanup();
        }
    }, 60000);

})();
