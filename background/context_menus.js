/**
 * File: context_menus.js
 * Purpose: Xử lý các options click chuột phải (Thêm vào tủ đồ, Thử với Fitly)
 * Layer: Application / Controller
 * * Data Contract:
 * - Exports: createContextMenus, handleContextTryonImage, handleContextAddWardrobe
 */

import { inferCategoryFromUrl } from './infer_clothing_category_from_url.js';
import { log } from './debug_logger.js';

export function createContextMenus() {
    chrome.contextMenus.removeAll(() => {
        // Parent menu - xuất hiện khi right-click vào ảnh, link, video, hoặc bất kỳ đâu trên trang
        chrome.contextMenus.create({
            id: 'fitly-parent',
            title: 'Fitly Virtual Try-On',
            contexts: ['image', 'link', 'video', 'page']
        });

        chrome.contextMenus.create({
            id: 'fitly-try-on',
            parentId: 'fitly-parent',
            title: 'Thử đồ này với Fitly',
            contexts: ['image', 'link', 'video', 'page']
        });

        chrome.contextMenus.create({
            id: 'fitly-add-wardrobe',
            parentId: 'fitly-parent',
            title: 'Thêm vào tủ đồ',
            contexts: ['image', 'link', 'video', 'page']
        });

        chrome.contextMenus.create({
            id: 'fitly-region-capture',
            parentId: 'fitly-parent',
            title: 'Chọn vùng ảnh',
            contexts: ['image', 'link', 'video', 'page']
        });
    });
}

export async function handleContextTryonImage(data, tab, skipOpen = false) {
    if (!tab) return { success: false, error: 'No tab context' };

    // STEP 1: Mở sidePanel — bỏ qua nếu đã mở inline từ service_worker.js
    // Khi gọi từ hover button, service_worker.js đã gọi sidePanel.open() inline
    // để giữ user gesture context (SW module loading có thể làm hết hạn gesture).
    let sidebarOpened = skipOpen;
    if (!skipOpen) {
        try {
            await chrome.sidePanel.open({ windowId: tab.windowId });
            sidebarOpened = true;
        } catch (e) {
            console.warn('[Fitly] sidePanel.open with windowId failed:', e.message);
            try {
                await chrome.sidePanel.open({ tabId: tab.id });
                sidebarOpened = true;
            } catch (e2) {
                console.warn('[Fitly] sidePanel.open with tabId failed:', e2.message);
            }
        }
    }

    if (!sidebarOpened) {
        console.error('[Fitly] Could not open side panel at all');
        chrome.notifications.create('sidepanel-error-' + Date.now(), {
            type: 'basic',
            iconUrl: 'icons/icon128.png',
            title: 'Fitly',
            message: 'Không thể mở sidebar. Vui lòng click vào icon Fitly trên thanh công cụ.'
        });
        return { success: false, error: 'Could not open side panel' };
    }

    // STEP 2: Lưu pending image vào session storage (sidebar sẽ đọc khi init)
    try {
        const pendingImage = data.previewDataUrl || data.srcUrl;
        const originalUrl = data.originalUrl || data.srcUrl;
        console.log('[Fitly][DEBUG-CTX-HANDLER] handleContextTryonImage called');
        console.log('[Fitly][DEBUG-CTX-HANDLER] pendingImage:', pendingImage?.substring(0, 100) || 'NULL');
        console.log('[Fitly][DEBUG-CTX-HANDLER] originalUrl:', originalUrl?.substring(0, 100) || 'NULL');
        console.log('[Fitly][DEBUG-CTX-HANDLER] pageUrl:', data.pageUrl?.substring(0, 80) || 'NULL');

        // STEP 2b: Infer category from metadata (altText, productTitle, nearbyText, URL)
        let detectedCategory = null;
        if (typeof inferCategoryFromUrl === 'function') {
            const combinedText = [
                data.productTitle || '',
                data.altText || '',
                data.nearbyText || '',
                data.pageUrl || ''
            ].filter(Boolean).join(' ');
            const inferred = inferCategoryFromUrl(combinedText);
            if (inferred && inferred !== 'unknown') {
                detectedCategory = inferred;
                console.log('[Fitly][DEBUG-CTX-HANDLER] Category inferred:', detectedCategory);
            }
        }

        await chrome.storage.session.set({
            pending_clothing_image: pendingImage,
            pending_original_url: originalUrl,
            pending_source_url: data.pageUrl,
            pending_detected_category: detectedCategory || '',
        });
        console.log('[Fitly][DEBUG-CTX-HANDLER] ✅ Session storage set successfully');
    } catch (e) {
        console.warn('[Fitly][DEBUG-CTX-HANDLER] ❌ Error setting session storage:', e);
    }

    // STEP 3: Gửi message đến tab content script (nếu đang lắng nghe)
    const captureImage = data.previewDataUrl || data.srcUrl;
    const originalUrl = data.originalUrl || data.srcUrl;
    // Re-read detectedCategory from what we computed above by inferring again (or read from closure)
    let detectedCategoryForMsg = null;
    if (typeof inferCategoryFromUrl === 'function') {
        const combinedText = [
            data.productTitle || '',
            data.altText || '',
            data.nearbyText || '',
            data.pageUrl || ''
        ].filter(Boolean).join(' ');
        const inferred = inferCategoryFromUrl(combinedText);
        if (inferred && inferred !== 'unknown') {
            detectedCategoryForMsg = inferred;
        }
    }
    chrome.tabs.sendMessage(tab.id, {
        type: 'CAPTURE_IMAGE',
        imageUrl: captureImage,
        originalUrl: originalUrl,
        sourceUrl: data.pageUrl,
        detectedCategory: detectedCategoryForMsg || null,
    }).catch(() => { });

    // STEP 3b: Gửi CAPTURE_IMAGE qua chrome.runtime.sendMessage — đến sidebar trực tiếp
    // Sidebar dùng chrome.runtime.onMessage, KHÔNG nhận chrome.tabs.sendMessage.
    // Đảm bảo sidebar nhận ảnh ngay khi listener đã sẵn sàng.
    chrome.runtime.sendMessage({
        type: 'CAPTURE_IMAGE',
        imageUrl: captureImage,
        originalUrl: originalUrl,
        sourceUrl: data.pageUrl,
        detectedCategory: detectedCategoryForMsg || null,
    }).catch(() => { });

    // STEP 4: Gửi SHOW_PENDING_CLOTHING đến sidebar với retry
    // Sidebar cần thời gian để init (auth check, load models, setup listeners...)
    // Retry nhiều lần vì không biết sidebar mất bao lâu để sẵn sàng
    const sendPendingClothing = () => {
        chrome.runtime.sendMessage({
            type: 'SHOW_PENDING_CLOTHING'
        }).catch(() => { });
    };

    // Retry: 500ms/1.5s/3s/6s/10s — cover sidebar init 0.5-10 giây
    // - 500ms: sidebar đã load nhanh (cached, auth remember)
    // - 1.5s/3s: sidebar init bình thường
    // - 6s/10s: sidebar auth check timeout (5s) + data loads
    setTimeout(sendPendingClothing, 500);
    setTimeout(sendPendingClothing, 1500);
    setTimeout(sendPendingClothing, 3000);
    setTimeout(sendPendingClothing, 6000);
    setTimeout(sendPendingClothing, 10000);

    return { success: true };
}

export async function handleContextAddWardrobe(data, tab, skipOpen = false) {
    if (!tab) return { success: false, error: 'No tab context' };

    try {
        // STEP 1: Mở sidebar — bỏ qua nếu đã mở inline từ service_worker.js
        let sidebarOpened = skipOpen;
        if (!skipOpen) {
            try {
                await chrome.sidePanel.open({ windowId: tab.windowId });
                sidebarOpened = true;
            } catch (e) {
                console.warn('[Fitly] sidePanel.open with windowId failed:', e.message);
                try {
                    await chrome.sidePanel.open({ tabId: tab.id });
                    sidebarOpened = true;
                } catch (e2) {
                    console.warn('[Fitly] sidePanel.open with tabId failed:', e2.message);
                }
            }
        }

        if (!sidebarOpened) {
            console.error('[Fitly] Could not open side panel for wardrobe');
            chrome.notifications.create('sidepanel-error-' + Date.now(), {
                type: 'basic',
                iconUrl: 'icons/icon128.png',
                title: 'Fitly',
                message: 'Không thể mở sidebar. Vui lòng click vào icon Fitly trên thanh công cụ.'
            });
            return { success: false, error: 'Could not open side panel' };
        }

        // STEP 2: Extract source name
        let sourceName = 'Web';
        try {
            if (data.pageUrl) {
                sourceName = new URL(data.pageUrl).hostname;
            }
        } catch (e) {
            console.warn('[Fitly] Could not parse pageUrl:', data.pageUrl);
        }

        // STEP 3: Build context text to detect category
        let contextText = '';
        if (data.altText) contextText += ' ' + data.altText;
        if (data.productTitle) contextText += ' ' + data.productTitle;
        if (data.nearbyText) contextText += ' ' + data.nearbyText;

        // STEP 4: Auto-detect category
        const detectedCategory = inferCategoryFromUrl(data.srcUrl, data.pageUrl, contextText);
        log('[Fitly] Detected category:', detectedCategory, '| context:', contextText.trim().slice(0, 80));

        // STEP 5: Store pending wardrobe item vào session storage để sidebar đọc
        const originalUrl = data.originalUrl || data.srcUrl;
        await chrome.storage.session.set({
            pending_wardrobe_item: {
                imageUrl: data.srcUrl,
                originalUrl: originalUrl,
                pageUrl: data.pageUrl || '',
                detectedCategory: detectedCategory,
                sourceName: sourceName,
                altText: data.altText || '',
            }
        });
        log('[Fitly] Stored pending wardrobe item');

        // STEP 6: Gửi message đến sidebar để mở modal — retry nhiều lần
        const sendWardrobeModal = () => {
            chrome.runtime.sendMessage({
                type: 'SHOW_WARDROBE_CATEGORY_MODAL'
            }).catch(() => { });
        };

        // Retry: 500ms/1.5s/3s/6s/10s — cover sidebar init 0.5-10 giây
        setTimeout(sendWardrobeModal, 500);
        setTimeout(sendWardrobeModal, 1500);
        setTimeout(sendWardrobeModal, 3000);
        setTimeout(sendWardrobeModal, 6000);
        setTimeout(sendWardrobeModal, 10000);

        return { success: true };
    } catch (error) {
        console.error('[Fitly] Error in handleContextAddWardrobe:', error);
        chrome.notifications.create('wardrobe-error-' + Date.now(), {
            type: 'basic',
            iconUrl: 'icons/icon128.png',
            title: 'Fitly',
            message: 'Không thể mở tủ đồ. Vui lòng thử lại: ' + error.message
        });
        return { success: false, error: String(error) };
    }
}
