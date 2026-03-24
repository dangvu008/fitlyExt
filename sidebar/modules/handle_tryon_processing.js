/**
 * File: handle_tryon_processing.js
 * Purpose: Xử lý luồng try-on - validate ảnh, gọi backend, cập nhật gems
 * Layer: Application
 *
 * Input: state.modelImage, state.selectedItems, state.gemsBalance
 * Output: Kết quả try-on thêm vào state.results, gems balance giảm
 *
 * Flow:
 * 1. processTryOn → validate inputs → gọi PROCESS_TRYON
 * 2. validateTryOnResult → check ảnh hợp lệ trước khi trừ gems
 * 3. validateImageUrl → load test image với timeout
 * 4. Nếu ảnh lỗi → refund gems tự động
 */

async function validateImageUrl(imageUrl, timeout = 20000) {
    if (!imageUrl || typeof imageUrl !== 'string') {
        return { valid: false, error: 'URL ảnh không hợp lệ' };
    }

    if (!imageUrl.startsWith('http://') && !imageUrl.startsWith('https://') && !imageUrl.startsWith('data:')) {
        return { valid: false, error: 'URL ảnh phải bắt đầu bằng http://, https:// hoặc data:' };
    }

    return new Promise((resolve) => {
        const img = new Image();
        let resolved = false;

        const timeoutId = setTimeout(() => {
            if (!resolved) {
                resolved = true;
                img.src = '';
                resolve({ valid: false, error: 'Timeout: Ảnh tải quá lâu' });
            }
        }, timeout);

        img.onload = () => {
            if (!resolved) {
                resolved = true;
                clearTimeout(timeoutId);
                if (img.naturalWidth === 0 || img.naturalHeight === 0) {
                    resolve({ valid: false, error: 'Ảnh không có kích thước hợp lệ' });
                } else {
                    resolve({ valid: true, width: img.naturalWidth, height: img.naturalHeight });
                }
            }
        };

        img.onerror = () => {
            if (!resolved) {
                resolved = true;
                clearTimeout(timeoutId);
                resolve({ valid: false, error: 'Không thể tải ảnh - URL có thể bị hỏng hoặc bị chặn' });
            }
        };

        // NOTE: KHÔNG set img.crossOrigin = 'anonymous' — sẽ break validation
        // nếu server không gửi CORS header đúng (vd: Replicate URLs)
        img.src = imageUrl;
    });
}

async function validateTryOnResult(resultImageUrl) {
    // STEP 1: Try validation lần đầu (20s timeout)
    let validation = await validateImageUrl(resultImageUrl);
    if (validation.valid) return { valid: true };

    // STEP 2: Retry lần 2 nếu timeout — Replicate CDN đôi khi chậm lần đầu
    console.warn('[validateTryOnResult] First attempt failed:', validation.error, '— retrying...');
    await new Promise(r => setTimeout(r, 2000)); // Wait 2s before retry
    validation = await validateImageUrl(resultImageUrl, 30000); // 30s timeout for retry
    if (validation.valid) return { valid: true };

    return { valid: false, error: `Ảnh kết quả lỗi: ${validation.error}. Gems sẽ không bị trừ.` };
}

function getItemTransferMode(item) {
    const raw = item?.transferMode || item?.transfer_mode;
    return raw === 'full_outfit' ? 'full_outfit' : 'single_item';
}

/**
 * Resolve try-on mode for current selection.
 * - copy_outfit: default for a single selected reference, matching the
 *   reference repo's more reliable sandwich flow for one-image try-ons.
 * - style_items: used when mixing multiple garments in one request.
 */
function resolveTryOnModeForSelection(items) {
    if (!Array.isArray(items) || items.length === 0) {
        return 'style_items';
    }

    const hasExplicitFullOutfit = items.some(item => getItemTransferMode(item) === 'full_outfit');
    if (hasExplicitFullOutfit) {
        return 'copy_outfit';
    }

    if (items.length === 1) {
        return 'copy_outfit';
    }

    return 'style_items';
}

async function processTryOn(event) {
    console.log('[DEBUG-TRYON] ========== BẮT ĐẦU PROCESS TRY-ON ==========');
    console.log('[DEBUG-TRYON] Timestamp:', new Date().toISOString());
    console.log('[DEBUG-TRYON] state.modelImage:', state.modelImage ? `exists (${state.modelImage.substring(0, 50)}...)` : 'NULL');
    console.log('[DEBUG-TRYON] state.selectedItems:', state.selectedItems.length, 'items');
    console.log('[DEBUG-TRYON] state.gemsBalance:', state.gemsBalance);
    console.log('[DEBUG-TRYON] state.authenticated:', state.authenticated);
    if (!state.modelImage || state.selectedItems.length === 0) {
        showToast(t('select_model_and_item'), 'error');
        return;
    }

    if (state.gemsBalance < GEM_COST_STANDARD) {
        showToast(t('error_insufficient_gems'), 'error');
        chrome.tabs.create({ url: 'http://localhost:3000/profile' });
        return;
    }

    const useMock = event?.shiftKey;

    // Unified confirmation: gem cost + quality warnings + transfer mode — 1 dialog duy nhất
    if (window.deepValidateBeforeTryOn) {
        const qualityCheck = await deepValidateBeforeTryOn(state.selectedItems, {
            gemCost: GEM_COST_STANDARD,
            currentBalance: state.gemsBalance,
        });
        if (!qualityCheck.proceed) return;
    }

    showLoading(true, useMock ? t('running_simulation') : t('processing'));
    updateProgress(10);

    state.tryonProcessing = true;
    const tryOnMode = resolveTryOnModeForSelection(state.selectedItems);
    console.log('[DEBUG-TRYON] mode:', tryOnMode);
    console.log('[DEBUG-TRYON] Confirmed by user, starting processing...');
    try {

        const progressInterval = setInterval(() => {
            const current = parseInt(elements.loadingProgressBar?.style.width || '10');
            if (current < 85) updateProgress(current + Math.random() * 10);
        }, 800);

        const clothingImagesPayload = await Promise.all(state.selectedItems.map(async (item, idx) => {
            let imagePayload = item.imageUrl;
            
            // Convert local assets to base64
            if (imagePayload && imagePayload.startsWith('/assets/')) {
                try {
                    const extUrl = chrome.runtime.getURL(imagePayload.substring(1));
                    const res = await fetch(extUrl);
                    const blob = await res.blob();
                    imagePayload = await new Promise((resolve) => {
                        const reader = new FileReader();
                        reader.onloadend = () => resolve(reader.result);
                        reader.readAsDataURL(blob);
                    });
                } catch(e) { console.error('Base64 convert error:', e) }
            } else if (imagePayload?.startsWith('http') && window.fetchImageViaBackground) {
                try {
                    const dataUrl = await fetchImageViaBackground(imagePayload, item.sourceUrl || state.clothingSourceUrl || null);
                    if (dataUrl) imagePayload = dataUrl;
                } catch (_) { /* keep original URL */ }
            }

            const requestedTransferMode = getItemTransferMode(item);
            const finalTransferMode = tryOnMode === 'copy_outfit'
                ? (idx === 0 ? 'full_outfit' : 'single_item')
                : requestedTransferMode;

            return {
                image: imagePayload,
                category: item.category || 'top',
                name: item.name || 'Item',
                image_type: item.imageType || item.image_type || 'unknown',
                is_primary: item.isPrimary ?? item.is_primary ?? (idx === 0),
                sub_category: item.subCategory || item.sub_category || undefined,
                transfer_mode: finalTransferMode
            };
        }));
        const primaryClothingImage = clothingImagesPayload.find(i => i.is_primary)?.image || state.clothingImage;

        console.log('[DEBUG-TRYON] 📤 Sending PROCESS_TRYON message to background...');
        console.log('[DEBUG-TRYON] clothingImagesPayload:', clothingImagesPayload.length, 'items');
        
        // Convert modelImage to base64 if it's a local asset
        let finalModelImage = state.modelImage;
        if (finalModelImage && finalModelImage.startsWith('/assets/')) {
            try {
                const extUrl = chrome.runtime.getURL(finalModelImage.substring(1));
                const res = await fetch(extUrl);
                const blob = await res.blob();
                finalModelImage = await new Promise((resolve) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result);
                    reader.readAsDataURL(blob);
                });
            } catch(e) { console.error('Base64 convert error:', e) }
        }

        const sendTimestamp = Date.now();
        let response;
        try {
            response = await chrome.runtime.sendMessage({
                type: 'PROCESS_TRYON',
                data: {
                    person_image: finalModelImage,
                    clothing_images: clothingImagesPayload,
                    clothing_image: primaryClothingImage,
                    source_url: state.clothingSourceUrl,
                    quality: 'standard',
                    use_mock: useMock,
                    bypass_cache: true,
                    provider_preference: 'auto',
                    tryon_mode: tryOnMode
                }
            });
        } catch (sendErr) {
            console.error('[DEBUG-TRYON] ❌ chrome.runtime.sendMessage FAILED:', sendErr);
            console.error('[DEBUG-TRYON] Error name:', sendErr.name, '| message:', sendErr.message);
            console.error('[DEBUG-TRYON] This usually means Service Worker was killed mid-processing');
            throw sendErr;
        }
        const responseTime = Date.now() - sendTimestamp;
        console.log('[DEBUG-TRYON] 📥 Response received in', responseTime, 'ms');
        console.log('[DEBUG-TRYON] response:', JSON.stringify(response, null, 2));

        clearInterval(progressInterval);
        updateProgress(100);

        if (!response) {
            console.error('[DEBUG-TRYON] ❌ Response is null/undefined — SW có thể đã bị kill');
            showErrorOverlay(true, 'Không nhận được phản hồi từ background. Vui lòng thử lại.');
            return;
        }

        if (response.success) {
            updateProgress(95);
            if (elements.loadingText) elements.loadingText.textContent = t('checking_image');

            if (response.cached) {
                console.warn('[DEBUG-TRYON] ⚠️ Backend returned cached result — AI provider may not have been invoked for this request');
            }

            const imageValidation = await validateTryOnResult(response.result_image_url);

            if (!imageValidation.valid) {
                console.error('[Fitly] Result image validation failed, requesting refund...');
                try {
                    const refundResponse = await chrome.runtime.sendMessage({
                        type: 'REFUND_GEMS',
                        data: {
                            reason: 'Invalid result image: ' + imageValidation.error,
                            amount: response.gems_used || GEM_COST_STANDARD,
                            tryonId: response.tryon_id
                        }
                    });
                    if (refundResponse?.success && refundResponse.newBalance !== undefined) {
                        state.gemsBalance = refundResponse.newBalance;
                    }
                } catch (refundError) {
                    console.error('[Fitly] Refund request failed:', refundError);
                }
                showErrorOverlay(true, imageValidation.error);
                updateUI();
                return;
            }

            const firstClothingUrl = state.selectedItems?.[0]?.imageUrl || state.clothingImage;
            addResult(response.result_image_url, firstClothingUrl, state.modelImage, null, response.tryon_id || null);
            state.gemsBalance -= response.gems_used || GEM_COST_STANDARD;

            // Save test data for Test Results Panel
            state._lastTryonModelImage = state.modelImage;
            state._lastTryonClothingImages = state.selectedItems.map(i => ({ ...i }));
            state._lastTryonResultImage = response.result_image_url;
            state._lastTryonPrompt = response.prompt_used || '(Backend không trả về prompt)';
            state._lastTryonTimestamp = Date.now();



            await loadUserModels();
            await loadRecentClothing();
            updateUI();
        } else {
            const errorMessage = response.error || t('error_occurred');
            const errorCode = response.errorCode;
            console.error('[DEBUG-TRYON] ❌ Try-on FAILED');
            console.error('[DEBUG-TRYON] errorCode:', errorCode);
            console.error('[DEBUG-TRYON] errorMessage:', errorMessage);
            console.error('[DEBUG-TRYON] Full response:', JSON.stringify(response));

            // Xử lý error dựa trên errorCode thay vì keyword matching
            // Chỉ logout khi errorCode === 'AUTH_EXPIRED' (token thực sự hết hạn và refresh fail)

            if (errorCode === 'TIMEOUT') {
                // Timeout — Edge Function mất quá lâu, KHÔNG logout
                const timeoutMsg = 'Xử lý ảnh quá lâu. Vui lòng thử lại sau.';
                showToast(timeoutMsg, 'warning');
                showErrorOverlay(true, errorMessage || timeoutMsg);
                return;
            }

            if (errorCode === 'NETWORK_ERROR') {
                // Network error — mất kết nối, KHÔNG logout
                const networkMsg = 'Lỗi kết nối. Vui lòng kiểm tra mạng và thử lại.';
                showToast(networkMsg, 'warning');
                showErrorOverlay(true, errorMessage || networkMsg);
                return;
            }

            if (errorCode === 'AUTH_EXPIRED') {
                // Auth expired — token hết hạn và refresh cũng fail
                // KHÔNG auto-logout → giữ state (selectedItems, modelImage) để user retry sau khi re-login
                console.error('[DEBUG-TRYON] 🔴 AUTH_EXPIRED detected — hiện thông báo re-login (KHÔNG auto-logout)');
                console.error('[DEBUG-TRYON] Lý do: Token hết hạn + refresh thất bại');
                showAuthExpiredOverlay();
                return;
            }

            // Other errors — show error overlay, KHÔNG logout
            // Nếu có refund, backend sẽ tự động xử lý và trả về balance mới
            if (response.refunded && response.newBalance !== undefined) {
                state.gemsBalance = response.newBalance;
                updateUI();
            }

            showErrorOverlay(true, errorMessage);
        }
    } catch (error) {
        console.error('[DEBUG-TRYON] ❌ OUTER CATCH — unexpected error:', error);
        console.error('[DEBUG-TRYON] Error type:', error.constructor?.name);
        console.error('[DEBUG-TRYON] Error message:', error.message);
        console.error('[DEBUG-TRYON] Stack:', error.stack);
        showErrorOverlay(true, t('processing_error'));
    } finally {
        state.tryonProcessing = false;
        showLoading(false);
    }
}

// Expose ra window
window.validateImageUrl = validateImageUrl;
window.validateTryOnResult = validateTryOnResult;
window.processTryOn = processTryOn;
window.resolveTryOnModeForSelection = resolveTryOnModeForSelection;
