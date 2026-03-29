/**
 * File: message_listener.js
 * Purpose: Lắng nghe messages từ background/content scripts và xử lý tương ứng.
 * Layer: Application (Sidebar Message Handler)
 *
 * Dependencies: state, checkAuthState, toggleClothingSelection, getCategoryLabel,
 * renderResultThumbnails, saveResultOutfit, checkPendingClothingImage, openAddWardrobeModal,
 * loadRecentClothing, showToast, showAuthSection, t()
 *
 * Flow: chrome.runtime.onMessage → switch(type) → delegate to handler functions
 */

function listenForMessages() {
    chrome.runtime.onMessage.addListener((message) => {
        switch (message.type) {
            // CAPTURE_IMAGE: Gửi bởi context_menus.js qua chrome.tabs.sendMessage
            // khi user click hover button hoặc context menu khi sidebar đã mở sẵn
            case 'CAPTURE_IMAGE':
                if (message.imageUrl) {
                    (async () => {
                        const sourceUrl = message.sourceUrl || null;
                        const originalUrl = typeof window.normalizeImageUrlForSidebar === 'function'
                            ? window.normalizeImageUrlForSidebar(message.originalUrl || message.imageUrl, sourceUrl)
                            : (message.originalUrl || message.imageUrl);

                        if (typeof window.consumeUploadModalWebImage === 'function') {
                            const claimedByUploadModal = await window.consumeUploadModalWebImage({
                                imageUrl: message.imageUrl,
                                originalUrl,
                                sourceUrl,
                            });
                            if (claimedByUploadModal) {
                                return;
                            }
                        }

                        console.log('[Fitly][DEBUG-SIDEBAR] ====== CAPTURE_IMAGE received ======');
                        console.log('[Fitly][DEBUG-SIDEBAR] imageUrl:', message.imageUrl?.substring(0, 100));
                        console.log('[Fitly][DEBUG-SIDEBAR] originalUrl:', originalUrl?.substring(0, 100));
                        console.log('[Fitly][DEBUG-SIDEBAR] sourceUrl:', sourceUrl?.substring(0, 80) || 'NULL');

                        // Track URL vừa capture để SHOW_PENDING_CLOTHING biết mà skip
                        state._lastCapturedUrl = originalUrl;
                        state._lastCapturedAt = Date.now();

                        await handleIncomingCapturedClothingImage({
                            imageUrl: message.imageUrl,
                            originalUrl,
                            sourceUrl,
                            saveToHistory: true,
                            trackRecentCapture: false,
                            detectedCategory: message.detectedCategory || null,
                        });
                    })().catch((e) => {
                        console.warn('[Fitly] CAPTURE_IMAGE handling failed:', e?.message || e);
                    });
                }
                break;
            case 'IMAGE_SELECTED': {
                (async () => {
                    const sourceUrl = message.sourceUrl || null;
                    const originalUrl = typeof window.normalizeImageUrlForSidebar === 'function'
                        ? window.normalizeImageUrlForSidebar(message.originalUrl || message.imageUrl, sourceUrl)
                        : (message.originalUrl || message.imageUrl);

                    if (typeof window.consumeUploadModalWebImage === 'function') {
                        const claimedByUploadModal = await window.consumeUploadModalWebImage({
                            imageUrl: message.imageUrl,
                            originalUrl,
                            sourceUrl,
                        });
                        if (claimedByUploadModal) {
                            return;
                        }
                    }

                    await handleIncomingCapturedClothingImage({
                        imageUrl: message.imageUrl,
                        originalUrl,
                        sourceUrl,
                        saveToHistory: false,
                        trackRecentCapture: true,
                        detectedCategory: message.detectedCategory || null,
                    });
                })().catch((e) => {
                    console.warn('[Fitly] IMAGE_SELECTED handling failed:', e?.message || e);
                });
                break;
            }
            case 'AUTH_STATE_CHANGED':
                console.log('[DEBUG-SIDEBAR-MSG] AUTH_STATE_CHANGED received at', new Date().toISOString());
                console.log('[DEBUG-SIDEBAR-MSG] state.authenticated before re-check:', state.authenticated);
                checkAuthState();
                break;
            case 'TOKEN_REFRESHED':
                console.log('[DEBUG-SIDEBAR-MSG] TOKEN_REFRESHED at', new Date().toISOString(), '| token:', message.token ? 'EXISTS' : 'NULL');
                break;
            case 'TOKEN_REFRESH_FAILED':
                console.error('[DEBUG-SIDEBAR-MSG] ❌ TOKEN_REFRESH_FAILED at', new Date().toISOString());
                console.error('[DEBUG-SIDEBAR-MSG] state.tryonProcessing:', state.tryonProcessing);
                console.error('[DEBUG-SIDEBAR-MSG] state.authenticated:', state.authenticated);
                // Guard: không force-logout nếu try-on đang processing
                // Proactive refresh có thể fail tạm thời khi token vừa được rotate
                if (state.tryonProcessing) {
                    console.log('[DEBUG-SIDEBAR-MSG] TOKEN_REFRESH_FAILED suppressed — try-on in progress');
                    break;
                }
                showToast(t('session_expired_please_login'), 'error');
                setTimeout(checkAuthState, 2000);
                break;
            case 'POPUP_CLOSED':
                state.activePopups = state.activePopups.filter(id => id !== message.id);
                renderResultThumbnails();
                break;
            case 'POPUP_OPENED':
                if (!state.activePopups.includes(message.id)) state.activePopups.push(message.id);
                renderResultThumbnails();
                break;
            case 'SAVE_RESULT_OUTFIT':
                saveResultOutfit(message.data);
                break;
            case 'RESULT_RENAMED':
                const resultToRename = state.results.find(r => r.id === message.id);
                if (resultToRename) { resultToRename.name = message.name; renderResultThumbnails(); }
                break;
            case 'WARDROBE_UPDATED':
                console.log('[Fitly] Wardrobe updated, refreshing...');
                loadRecentClothing().then(() => {
                    if (typeof renderWardrobeGrid === 'function') renderWardrobeGrid();
                });
                break;
            case 'SHOW_WARDROBE_CATEGORY_MODAL':
                // Nhận signal từ background: user vừa chọn "Thêm vào tủ đồ" từ context menu
                // STEP 1: Auth guard — phải đăng nhập mới được thêm vào tủ đồ
                (async () => {
                    try {
                        if (!state.authenticated) {
                            // Chưa đăng nhập → xóa pending item và chuyển đến màn đăng nhập
                            await chrome.storage.session.remove(['pending_wardrobe_item']).catch(() => { });
                            showToast('🔐 Vui lòng đăng nhập để thêm vào tủ đồ', 'warning');
                            showAuthSection();
                            return;
                        }

                        // STEP 2: Đã đăng nhập → lấy pending item và mở modal
                        const session = await chrome.storage.session.get(['pending_wardrobe_item']);
                        if (session.pending_wardrobe_item && typeof openAddWardrobeModal === 'function') {
                            openAddWardrobeModal(session.pending_wardrobe_item);
                            // Xóa pending item sau khi đã lấy
                            await chrome.storage.session.remove(['pending_wardrobe_item']);
                        }
                    } catch (e) {
                        console.error('[Fitly] Failed to open wardrobe modal:', e);
                    }
                })();
                break;
            case 'SHOW_PENDING_CLOTHING':
                // Nhận signal từ background: user vừa click chọn ảnh quần áo từ trang web
                // Sidebar đọc pending_clothing_image từ session storage và thêm vào selectedItems
                checkPendingClothingImage().catch(e => {
                    console.error('[Fitly] Failed to check pending clothing from SHOW_PENDING_CLOTHING:', e);
                });
                break;
        }
    });
}

function isCapturedImageAlreadySelected(displayUrl, originalUrl) {
    return state.selectedItems.some((item) =>
        item.imageUrl === displayUrl
        || item.imageUrl === originalUrl
        || item._originalUrl === originalUrl
        || item.originalUrl === originalUrl
    );
}

function persistCapturedClothingHistory(item, historyImageUrl) {
    chrome.runtime.sendMessage({
        type: 'SAVE_RECENT_CLOTHING',
        data: {
            id: item.id,
            imageUrl: historyImageUrl,
            originalUrl: item.originalUrl || item._originalUrl || historyImageUrl,
            sourceUrl: item.sourceUrl || null,
            category: item.category,
            name: item.name,
        }
    }).catch(() => { });
}

async function handleIncomingCapturedClothingImage(options = {}) {
    const {
        imageUrl,
        originalUrl,
        sourceUrl = null,
        saveToHistory = false,
        trackRecentCapture = false,
        detectedCategory = null,
    } = options;

    const prepared = typeof window.resolveUsableImageForSidebar === 'function'
        ? await window.resolveUsableImageForSidebar(imageUrl, sourceUrl)
        : {
            ok: true,
            displayUrl: await resolveDisplayImageUrl(imageUrl, sourceUrl),
            reason: null,
            via: 'legacy',
        };

    const displayUrl = prepared.displayUrl || imageUrl;

    console.log('[Fitly][DEBUG-SIDEBAR] displayUrl result:', displayUrl?.substring?.(0, 80) || displayUrl);
    console.log('[Fitly][DEBUG-SIDEBAR] displayUrl is data?:', !!displayUrl?.startsWith?.('data:'));

    if (isCapturedImageAlreadySelected(displayUrl, originalUrl)) {
        console.log('[Fitly][DEBUG-SIDEBAR] Captured image skipped - item already selected (dedup guard)');
        return { success: false, skipped: 'dedup' };
    }

    if (trackRecentCapture) {
        state._lastCapturedUrl = originalUrl;
        state._lastCapturedAt = Date.now();
    }

    // STEP: Determine category — use detected or ask user via picker
    let category = detectedCategory || null;
    let isOwned = undefined; // undefined = let backend decide based on storage_type
    if (!category && typeof window.showQuickCategoryPicker === 'function') {
        // No metadata available (region capture / image picker) → ask user
        console.log('[Fitly][DEBUG-SIDEBAR] No category detected — showing quick category picker');
        const pickerResult = await window.showQuickCategoryPicker(displayUrl);
        if (!pickerResult) {
            // User cancelled picker → abort
            console.log('[Fitly][DEBUG-SIDEBAR] User cancelled category picker, aborting capture');
            return { success: false, skipped: 'category_cancelled' };
        }
        category = pickerResult.category;
        isOwned = pickerResult.isOwned;
        console.log('[Fitly][DEBUG-SIDEBAR] User selected category:', category, 'isOwned:', isOwned);
    }
    // Fallback: use sidebar's current category filter if still null
    if (!category) {
        category = state.selectedCategory || 'top';
    }

    const item = {
        id: `capture-${Date.now()}`,
        imageUrl: displayUrl,
        name: getCategoryLabel(category) || t('captured_item'),
        category,
        sourceUrl,
        originalUrl,
        _originalUrl: originalUrl,
        is_owned: isOwned,
    };

    const historyImageUrl = originalUrl?.startsWith?.('blob:') ? displayUrl : (originalUrl || displayUrl);

    const applySelection = () => {
        console.log('[Fitly][DEBUG-SIDEBAR] ✅ Calling toggleClothingSelection with prepared displayUrl');
        toggleClothingSelection(item);
        if (saveToHistory) {
            persistCapturedClothingHistory(item, historyImageUrl);
        }
    };

    if (!prepared.ok) {
        console.warn('[Fitly][DEBUG-SIDEBAR] Captured image is not renderable in sidebar:', prepared.reason, prepared.via);

        if (typeof window.showImageErrorModal === 'function') {
            window.showImageErrorModal(displayUrl || originalUrl || imageUrl, {
                title: 'Ảnh này chưa hiển thị ổn định',
                description: 'Fitly đã lấy được phần tử nhưng sidebar không tải được ảnh thật. Trang này có thể đang chặn link ảnh hoặc thay ảnh bằng zoom/slider động. Hãy dùng "Chọn vùng trên trang" để chụp đúng phần ảnh bạn đang thấy.',
                actions: [
                    {
                        action: 'region',
                        label: '📷 Chọn vùng trên trang',
                        className: 'primary',
                        onClick: () => window.startRegionCaptureSelection?.(),
                    },
                    {
                        action: 'use-anyway',
                        label: 'Vẫn dùng ảnh này',
                        className: 'secondary',
                        onClick: () => {
                            applySelection();
                            showToast('Ảnh đã được thêm, nhưng nếu preview bị lỗi hãy dùng Chọn vùng để lấy ảnh ổn định hơn.', 'warning');
                        },
                    },
                    {
                        action: 'close',
                        label: 'Đóng',
                        className: 'tertiary',
                    }
                ],
            });
        } else {
            showToast('Không thể xác nhận ảnh này. Hãy dùng Chọn vùng trên trang.', 'warning');
        }

        return { success: false, requiresManualRecovery: true, item, displayUrl };
    }

    applySelection();
    return { success: true, item, displayUrl };
}

async function resolveDisplayImageUrl(imageUrl, sourceUrl) {
    const normalizedUrl = typeof window.normalizeImageUrlForSidebar === 'function'
        ? window.normalizeImageUrlForSidebar(imageUrl, sourceUrl)
        : imageUrl;

    if (!normalizedUrl || !normalizedUrl.startsWith('http')) {
        console.log('[Fitly][DEBUG-RESOLVE] Skip: not http URL:', normalizedUrl?.substring(0, 60));
        return normalizedUrl;
    }
    if (!window.fetchImageViaBackground) {
        console.warn('[Fitly][DEBUG-RESOLVE] fetchImageViaBackground not available!');
        return normalizedUrl;
    }
    try {
        console.log('[Fitly][DEBUG-RESOLVE] Proxy fetching via SW:', normalizedUrl.substring(0, 100));
        const dataUrl = await fetchImageViaBackground(normalizedUrl, sourceUrl || null);
        console.log('[Fitly][DEBUG-RESOLVE] Result:', dataUrl ? `data URL (${dataUrl.length} chars)` : 'NULL');
        return dataUrl || normalizedUrl;
    } catch (e) {
        console.warn('[Fitly][DEBUG-RESOLVE] Error:', e?.message);
        return normalizedUrl;
    }
}

function listenForStorageChanges() {
    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        if (changes.selectedItems?.newValue) {
            state.selectedItems = changes.selectedItems.newValue;
            updateUI();
        }
    });
}

// Expose ra window
window.listenForMessages = listenForMessages;
window.listenForStorageChanges = listenForStorageChanges;
window.handleIncomingCapturedClothingImage = handleIncomingCapturedClothingImage;
