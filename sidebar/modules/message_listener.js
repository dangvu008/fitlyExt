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
                        const originalUrl = message.originalUrl || message.imageUrl;
                        const sourceUrl = message.sourceUrl || null;
                        console.log('[Fitly][DEBUG-SIDEBAR] ====== CAPTURE_IMAGE received ======');
                        console.log('[Fitly][DEBUG-SIDEBAR] imageUrl:', message.imageUrl?.substring(0, 100));
                        console.log('[Fitly][DEBUG-SIDEBAR] originalUrl:', originalUrl?.substring(0, 100));
                        console.log('[Fitly][DEBUG-SIDEBAR] sourceUrl:', sourceUrl?.substring(0, 80) || 'NULL');

                        const displayUrl = await resolveDisplayImageUrl(message.imageUrl, sourceUrl);
                        console.log('[Fitly][DEBUG-SIDEBAR] displayUrl result:', displayUrl?.substring(0, 80));
                        console.log('[Fitly][DEBUG-SIDEBAR] displayUrl is data:?', displayUrl?.startsWith('data:'));

                        // DEDUP GUARD: Tránh race condition với SHOW_PENDING_CLOTHING
                        // Cả hai kênh (CAPTURE_IMAGE + SHOW_PENDING_CLOTHING) có thể deliver cùng image
                        // Nếu item đã được select rồi → skip để không toggle → deselect nhầm
                        const alreadySelected = state.selectedItems.some(i =>
                            i.imageUrl === displayUrl
                            || i.imageUrl === originalUrl
                            || i._originalUrl === originalUrl
                        );
                        if (alreadySelected) {
                            console.log('[Fitly][DEBUG-SIDEBAR] CAPTURE_IMAGE skipped - item already selected (dedup guard)');
                            return;
                        }

                        // Track URL vừa capture để SHOW_PENDING_CLOTHING biết mà skip
                        state._lastCapturedUrl = originalUrl;
                        state._lastCapturedAt = Date.now();

                        const captureId = `capture-${Date.now()}`;
                        const captureName = getCategoryLabel(state.selectedCategory) || t('captured_item');
                        const historyImageUrl = originalUrl.startsWith('blob:') ? displayUrl : originalUrl;
                        console.log('[Fitly][DEBUG-SIDEBAR] ✅ Calling toggleClothingSelection with displayUrl');
                        toggleClothingSelection({
                            id: captureId,
                            imageUrl: displayUrl,
                            name: captureName,
                            category: state.selectedCategory,
                            sourceUrl: sourceUrl,
                            originalUrl: originalUrl,
                            _originalUrl: originalUrl
                        });
                        // Lưu vào recent clothing history để hiển thị lại sau này
                        chrome.runtime.sendMessage({
                            type: 'SAVE_RECENT_CLOTHING',
                            data: {
                                id: captureId,
                                imageUrl: historyImageUrl,
                                originalUrl: originalUrl,
                                sourceUrl: sourceUrl,
                                category: state.selectedCategory,
                                name: captureName,
                            }
                        }).catch(() => { });
                    })().catch((e) => {
                        console.warn('[Fitly] CAPTURE_IMAGE handling failed:', e?.message || e);
                    });
                }
                break;
            case 'IMAGE_SELECTED': {
                (async () => {
                    const originalUrl = message.originalUrl || message.imageUrl;
                    const sourceUrl = message.sourceUrl || null;
                    const displayUrl = await resolveDisplayImageUrl(message.imageUrl, sourceUrl);

                    // Guard: chỉ thêm nếu chưa có trong selectedItems
                    const alreadySelectedImg = state.selectedItems.some(i =>
                        i.imageUrl === displayUrl
                        || i.imageUrl === originalUrl
                        || i._originalUrl === originalUrl
                    );
                    if (!alreadySelectedImg) {
                        toggleClothingSelection({
                            id: `capture-${Date.now()}`,
                            imageUrl: displayUrl,
                            name: getCategoryLabel(state.selectedCategory) || t('captured_item'),
                            category: state.selectedCategory,
                            sourceUrl: sourceUrl,
                            originalUrl: originalUrl,
                            _originalUrl: originalUrl
                        });
                    }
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

async function resolveDisplayImageUrl(imageUrl, sourceUrl) {
    if (!imageUrl || !imageUrl.startsWith('http')) {
        console.log('[Fitly][DEBUG-RESOLVE] Skip: not http URL:', imageUrl?.substring(0, 60));
        return imageUrl;
    }
    if (!window.fetchImageViaBackground) {
        console.warn('[Fitly][DEBUG-RESOLVE] fetchImageViaBackground not available!');
        return imageUrl;
    }
    try {
        console.log('[Fitly][DEBUG-RESOLVE] Proxy fetching via SW:', imageUrl.substring(0, 100));
        const dataUrl = await fetchImageViaBackground(imageUrl, sourceUrl || null);
        console.log('[Fitly][DEBUG-RESOLVE] Result:', dataUrl ? `data URL (${dataUrl.length} chars)` : 'NULL');
        return dataUrl || imageUrl;
    } catch (e) {
        console.warn('[Fitly][DEBUG-RESOLVE] Error:', e?.message);
        return imageUrl;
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
