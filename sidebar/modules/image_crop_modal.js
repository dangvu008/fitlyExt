/**
 * File: image_crop_modal.js
 * Purpose: Modal cho phép user chọn vùng ảnh (crop) khi ảnh quá phức tạp
 * Layer: Presentation
 *
 * Data Contract:
 * - Input:  imageUrl (string), options { title, subtitle, onConfirm, onCancel, onUseFullImage }
 * - Output: Promise<{ action: 'confirm'|'cancel'|'full', croppedDataUrl?: string }>
 *
 * Flow:
 * 1. showImageCropModal → inject CSS + build modal DOM
 * 2. Load ảnh vào canvas container → fit to modal
 * 3. Draggable crop box (8 handles) → resize/move
 * 4. Confirm → canvas crop → export JPEG dataUrl
 * 5. Cancel/Full → close modal
 *
 * Edge Cases: CORS images (fallback qua fetchImageViaBackground), very small images
 * Security: Không log image data
 */

// ==========================================
// CSS INJECTION
// ==========================================

function injectImageCropCSS() {
    if (document.getElementById('fitly-image-crop-style')) return;

    const style = document.createElement('style');
    style.id = 'fitly-image-crop-style';
    style.textContent = `
        /* ===== CROP MODAL BACKDROP ===== */
        .fitly-crop-backdrop {
            position: fixed;
            inset: 0;
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
            background: rgba(0, 0, 0, 0.65);
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            animation: fitly-crop-fade-in 0.25s ease-out;
        }

        .fitly-crop-backdrop.closing {
            animation: fitly-crop-fade-out 0.2s ease-in forwards;
        }

        @keyframes fitly-crop-fade-in {
            from { opacity: 0; }
            to   { opacity: 1; }
        }

        @keyframes fitly-crop-fade-out {
            from { opacity: 1; }
            to   { opacity: 0; }
        }

        /* ===== CROP DIALOG ===== */
        .fitly-crop-dialog {
            background: var(--color-card, #ffffff);
            border-radius: 20px;
            width: 92%;
            max-width: 420px;
            max-height: 90vh;
            display: flex;
            flex-direction: column;
            box-shadow: 0 16px 48px rgba(0,0,0,0.15), 0 4px 16px rgba(0,0,0,0.08);
            animation: fitly-crop-dialog-in 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
            overflow: hidden;
        }

        .fitly-crop-dialog.closing {
            animation: fitly-crop-dialog-out 0.18s ease-in forwards;
        }

        @keyframes fitly-crop-dialog-in {
            from { transform: scale(0.8) translateY(20px); opacity: 0; }
            to   { transform: scale(1) translateY(0);      opacity: 1; }
        }

        @keyframes fitly-crop-dialog-out {
            from { transform: scale(1) translateY(0);      opacity: 1; }
            to   { transform: scale(0.9) translateY(10px); opacity: 0; }
        }

        /* ===== HEADER ===== */
        .fitly-crop-header {
            display: flex;
            align-items: flex-start;
            gap: 10px;
            padding: 20px 20px 12px;
        }

        .fitly-crop-header-icon {
            font-size: 22px;
            line-height: 1;
            flex-shrink: 0;
            margin-top: 1px;
        }

        .fitly-crop-header-text {
            flex: 1;
        }

        .fitly-crop-title {
            font-size: 16px;
            font-weight: 700;
            color: var(--color-foreground, #4a4a4a);
            margin: 0 0 4px;
        }

        .fitly-crop-subtitle {
            font-size: 12px;
            color: var(--color-foreground-secondary, #8d8d8d);
            margin: 0;
            line-height: 1.4;
        }

        .fitly-crop-close-btn {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            border: none;
            background: var(--color-background-secondary, #f5f0eb);
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 18px;
            color: var(--color-foreground-secondary, #8d8d8d);
            flex-shrink: 0;
            transition: background 0.15s, transform 0.15s;
        }

        .fitly-crop-close-btn:hover {
            background: var(--color-muted, #e7e5e4);
            transform: scale(1.05);
        }

        /* ===== IMAGE CONTAINER ===== */
        .fitly-crop-image-area {
            position: relative;
            margin: 0 16px;
            border-radius: 12px;
            overflow: hidden;
            background: #1a1a1a;
            user-select: none;
            -webkit-user-select: none;
            touch-action: none;
        }

        .fitly-crop-image-area img {
            display: block;
            width: 100%;
            height: auto;
            pointer-events: none;
        }

        /* ===== CROP OVERLAY (dark area outside selection) ===== */
        .fitly-crop-overlay {
            position: absolute;
            inset: 0;
            pointer-events: none;
        }

        /* ===== CROP BOX ===== */
        .fitly-crop-box {
            position: absolute;
            border: 2px dashed rgba(255, 255, 255, 0.85);
            box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.5);
            cursor: move;
            z-index: 2;
            transition: none;
        }

        .fitly-crop-box::after {
            content: '';
            position: absolute;
            inset: 0;
            border: 1px solid rgba(255, 255, 255, 0.2);
            pointer-events: none;
        }

        /* ===== CROP HANDLES ===== */
        .fitly-crop-handle {
            position: absolute;
            width: 16px;
            height: 16px;
            background: #fff;
            border: 2px solid var(--color-primary, #8d6e63);
            border-radius: 3px;
            z-index: 3;
            box-shadow: 0 1px 4px rgba(0,0,0,0.3);
        }

        /* Corner handles */
        .fitly-crop-handle.nw { top: -8px; left: -8px; cursor: nw-resize; }
        .fitly-crop-handle.ne { top: -8px; right: -8px; cursor: ne-resize; }
        .fitly-crop-handle.sw { bottom: -8px; left: -8px; cursor: sw-resize; }
        .fitly-crop-handle.se { bottom: -8px; right: -8px; cursor: se-resize; }

        /* Edge handles */
        .fitly-crop-handle.n { top: -8px; left: 50%; transform: translateX(-50%); cursor: n-resize; }
        .fitly-crop-handle.s { bottom: -8px; left: 50%; transform: translateX(-50%); cursor: s-resize; }
        .fitly-crop-handle.w { left: -8px; top: 50%; transform: translateY(-50%); cursor: w-resize; }
        .fitly-crop-handle.e { right: -8px; top: 50%; transform: translateY(-50%); cursor: e-resize; }

        /* ===== RULE OF THIRDS GRID ===== */
        .fitly-crop-grid {
            position: absolute;
            inset: 0;
            pointer-events: none;
            z-index: 1;
        }

        .fitly-crop-grid-line {
            position: absolute;
            background: rgba(255, 255, 255, 0.25);
        }

        .fitly-crop-grid-line.h1 { top: 33.33%; left: 0; right: 0; height: 1px; }
        .fitly-crop-grid-line.h2 { top: 66.66%; left: 0; right: 0; height: 1px; }
        .fitly-crop-grid-line.v1 { left: 33.33%; top: 0; bottom: 0; width: 1px; }
        .fitly-crop-grid-line.v2 { left: 66.66%; top: 0; bottom: 0; width: 1px; }

        /* ===== BUTTONS ===== */
        .fitly-crop-actions {
            display: flex;
            gap: 8px;
            padding: 16px;
            align-items: center;
        }

        .fitly-crop-btn {
            height: 40px;
            border-radius: 12px;
            border: none;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            transition: transform 0.15s, box-shadow 0.15s, opacity 0.15s;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 0 16px;
        }

        .fitly-crop-btn:active {
            transform: scale(0.95);
        }

        .fitly-crop-btn-full {
            flex: 1;
            background: var(--color-background-secondary, #f5f0eb);
            color: var(--color-foreground, #4a4a4a);
            border: 1px solid var(--color-border-dark, #e7e5e4);
        }

        .fitly-crop-btn-full:hover {
            background: var(--color-muted, #f5f0eb);
            border-color: var(--color-primary, #bcaaa4);
        }

        .fitly-crop-btn-confirm {
            flex: 1.2;
            background: linear-gradient(135deg, #6B9DFC, #5B8DEE);
            color: #fff;
            box-shadow: 0 4px 12px rgba(91, 141, 238, 0.3);
        }

        .fitly-crop-btn-confirm:hover {
            box-shadow: 0 6px 18px rgba(91, 141, 238, 0.4);
            transform: translateY(-1px);
        }

        .fitly-crop-btn-confirm .material-symbols-outlined {
            font-size: 18px;
        }

        /* ===== ZOOM CONTROLS ===== */
        .fitly-crop-zoom-bar {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 8px 16px 4px;
        }

        .fitly-crop-zoom-icon {
            font-size: 14px;
            color: var(--color-foreground-secondary, #8d8d8d);
            flex-shrink: 0;
            user-select: none;
        }

        .fitly-crop-zoom-slider {
            flex: 1;
            -webkit-appearance: none;
            appearance: none;
            height: 4px;
            border-radius: 4px;
            background: var(--color-border-dark, #e7e5e4);
            outline: none;
            cursor: pointer;
        }

        .fitly-crop-zoom-slider::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: var(--color-primary, #8d6e63);
            cursor: pointer;
            box-shadow: 0 1px 4px rgba(0,0,0,0.2);
            transition: transform 0.15s;
        }

        .fitly-crop-zoom-slider::-webkit-slider-thumb:hover {
            transform: scale(1.2);
        }

        .fitly-crop-zoom-value {
            font-size: 11px;
            color: var(--color-foreground-secondary, #8d8d8d);
            min-width: 36px;
            text-align: right;
            font-variant-numeric: tabular-nums;
        }

        .fitly-crop-zoom-hint {
            font-size: 11px;
            color: var(--color-foreground-secondary, #8d8d8d);
            padding: 2px 16px 4px;
            display: flex;
            align-items: center;
            gap: 4px;
        }

        /* Scrollable container when zoomed */
        .fitly-crop-image-area.zoomed {
            overflow: auto;
            cursor: grab;
        }

        .fitly-crop-image-area.zoomed:active {
            cursor: grabbing;
        }

        .fitly-crop-zoom-inner {
            display: inline-block;
            min-width: 100%;
            min-height: 200px;
            position: relative;
        }

        .fitly-crop-zoom-inner img {
            display: block;
            width: 100%;
            height: auto;
            pointer-events: none;
        }
    `;
    document.head.appendChild(style);
}

// ==========================================
// MAIN: showImageCropModal
// ==========================================

/**
 * showImageCropModal - Hiển thị modal cho phép user crop vùng ảnh
 *
 * @param {string} imageUrl - URL hoặc dataUrl của ảnh cần crop
 * @param {Object} options
 * @param {string} [options.title] - Tiêu đề modal
 * @param {string} [options.subtitle] - Mô tả phụ
 * @returns {Promise<{action: 'confirm'|'cancel'|'full', croppedDataUrl?: string}>}
 */
function showImageCropModal(imageUrl, options = {}) {
    injectImageCropCSS();

    const title = options.title || t('image_crop.title') || 'Chọn vùng người mẫu';
    const subtitle = options.subtitle || t('image_crop.subtitle') || 'Kéo để chọn vùng chứa người mẫu bạn muốn copy outfit. Cắt bỏ phần text, banner hoặc người thừa.';
    const confirmText = options.confirmText || t('image_crop.confirm') || 'Xác nhận';
    const fullText = options.fullText || t('image_crop.use_full') || 'Dùng toàn bộ ảnh';

    return new Promise((resolve) => {
        // STEP 1: Build modal DOM
        const backdrop = document.createElement('div');
        backdrop.className = 'fitly-crop-backdrop';

        backdrop.innerHTML = `
            <div class="fitly-crop-dialog" role="dialog" aria-modal="true">
                <div class="fitly-crop-header">
                    <span class="fitly-crop-header-icon">✂️</span>
                    <div class="fitly-crop-header-text">
                        <h3 class="fitly-crop-title">${title}</h3>
                        <p class="fitly-crop-subtitle">${subtitle}</p>
                    </div>
                    <button class="fitly-crop-close-btn" title="${t('close') || 'Đóng'}">×</button>
                </div>
                <div class="fitly-crop-image-area" id="fitly-crop-image-area">
                    <div class="fitly-crop-zoom-inner" id="fitly-crop-zoom-inner">
                        <img id="fitly-crop-img" crossorigin="anonymous" alt="Crop preview">
                        <div class="fitly-crop-box" id="fitly-crop-box">
                            <div class="fitly-crop-grid">
                                <div class="fitly-crop-grid-line h1"></div>
                                <div class="fitly-crop-grid-line h2"></div>
                                <div class="fitly-crop-grid-line v1"></div>
                                <div class="fitly-crop-grid-line v2"></div>
                            </div>
                            <div class="fitly-crop-handle nw" data-dir="nw"></div>
                            <div class="fitly-crop-handle ne" data-dir="ne"></div>
                            <div class="fitly-crop-handle sw" data-dir="sw"></div>
                            <div class="fitly-crop-handle se" data-dir="se"></div>
                            <div class="fitly-crop-handle n" data-dir="n"></div>
                            <div class="fitly-crop-handle s" data-dir="s"></div>
                            <div class="fitly-crop-handle w" data-dir="w"></div>
                            <div class="fitly-crop-handle e" data-dir="e"></div>
                        </div>
                    </div>
                </div>
                <p class="fitly-crop-zoom-hint" id="fitly-crop-zoom-hint">
                    💡 Nhấp đúp vào vùng muốn phóng to
                </p>
                <div class="fitly-crop-zoom-bar">
                    <span class="fitly-crop-zoom-icon">🔍−</span>
                    <input type="range" class="fitly-crop-zoom-slider" id="fitly-crop-zoom-slider"
                           min="1" max="4" step="0.1" value="1">
                    <span class="fitly-crop-zoom-icon">🔍+</span>
                    <span class="fitly-crop-zoom-value" id="fitly-crop-zoom-value">100%</span>
                </div>
                <div class="fitly-crop-actions">
                    <button class="fitly-crop-btn fitly-crop-btn-full" id="fitly-crop-full-btn">${fullText}</button>
                    <button class="fitly-crop-btn fitly-crop-btn-confirm" id="fitly-crop-confirm-btn">
                        <span class="material-symbols-outlined">check</span>
                        ${confirmText}
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(backdrop);

        const dialog = backdrop.querySelector('.fitly-crop-dialog');
        const imgEl = backdrop.querySelector('#fitly-crop-img');
        const imageArea = backdrop.querySelector('#fitly-crop-image-area');
        const zoomInner = backdrop.querySelector('#fitly-crop-zoom-inner');
        const cropBox = backdrop.querySelector('#fitly-crop-box');
        const zoomSlider = backdrop.querySelector('#fitly-crop-zoom-slider');
        const zoomValueEl = backdrop.querySelector('#fitly-crop-zoom-value');
        const zoomHintEl = backdrop.querySelector('#fitly-crop-zoom-hint');

        // ZOOM STATE
        let currentZoom = 1;

        function applyZoom(newZoom, centerX, centerY) {
            const oldZoom = currentZoom;
            currentZoom = Math.max(1, Math.min(4, newZoom));

            // Update slider and display
            zoomSlider.value = currentZoom;
            zoomValueEl.textContent = `${Math.round(currentZoom * 100)}%`;

            // Update zoom hint
            if (currentZoom > 1) {
                zoomHintEl.textContent = '↔ Cuộn để di chuyển vùng nhìn • Nhấp đúp để thu nhỏ';
                imageArea.classList.add('zoomed');
            } else {
                zoomHintEl.innerHTML = '💡 Nhấp đúp vào vùng muốn phóng to';
                imageArea.classList.remove('zoomed');
            }

            // Scale inner container
            zoomInner.style.width = currentZoom > 1 ? `${100 * currentZoom}%` : '100%';

            // Maintain scroll center point
            if (centerX !== undefined && centerY !== undefined) {
                requestAnimationFrame(() => {
                    const scrollX = zoomInner.offsetWidth * centerX - imageArea.clientWidth / 2;
                    const scrollY = zoomInner.offsetHeight * centerY - imageArea.clientHeight / 2;
                    imageArea.scrollTo({
                        left: Math.max(0, scrollX),
                        top: Math.max(0, scrollY),
                        behavior: oldZoom === 1 || currentZoom === 1 ? 'smooth' : 'auto',
                    });
                });
            }
        }

        // Zoom slider change
        zoomSlider.addEventListener('input', (e) => {
            const v = parseFloat(e.target.value);
            // Maintain center ratio
            const ratioX = imageArea.scrollWidth > 0
                ? (imageArea.scrollLeft + imageArea.clientWidth / 2) / imageArea.scrollWidth
                : 0.5;
            const ratioY = imageArea.scrollHeight > 0
                ? (imageArea.scrollTop + imageArea.clientHeight / 2) / imageArea.scrollHeight
                : 0.5;
            applyZoom(v, ratioX, ratioY);
        });

        // Double-click to toggle zoom
        imageArea.addEventListener('dblclick', (e) => {
            const rect = imgEl.getBoundingClientRect();
            const clickX = (e.clientX - rect.left) / rect.width;
            const clickY = (e.clientY - rect.top) / rect.height;

            if (currentZoom < 2) {
                applyZoom(2.5, clickX, clickY);
            } else {
                applyZoom(1);
                imageArea.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
            }
        });

        // STEP 2: Close helper
        function closeModal(result) {
            backdrop.classList.add('closing');
            dialog.classList.add('closing');
            setTimeout(() => {
                backdrop.remove();
                resolve(result);
            }, 200);
        }

        // Close button & backdrop click & ESC
        backdrop.querySelector('.fitly-crop-close-btn').addEventListener('click', () => {
            closeModal({ action: 'cancel' });
        });

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeModal({ action: 'cancel' });
        });

        const handleEsc = (e) => {
            if (e.key === 'Escape') {
                document.removeEventListener('keydown', handleEsc);
                closeModal({ action: 'cancel' });
            }
        };
        document.addEventListener('keydown', handleEsc);

        // Full image button
        backdrop.querySelector('#fitly-crop-full-btn').addEventListener('click', () => {
            closeModal({ action: 'full' });
        });

        // Confirm button → crop and return
        backdrop.querySelector('#fitly-crop-confirm-btn').addEventListener('click', () => {
            try {
                const croppedDataUrl = performCrop(imgEl, cropBox, zoomInner);
                if (croppedDataUrl && croppedDataUrl.startsWith('data:')) {
                    closeModal({ action: 'confirm', croppedDataUrl });
                } else {
                    console.error('[Fitly Crop] Canvas export returned empty result');
                    showToast('❌ Không thể cắt ảnh — thử lưu ảnh về máy rồi tải lên', 'error');
                }
            } catch (err) {
                console.error('[Fitly Crop] Canvas tainted or export error:', err);
                showToast('❌ Không thể cắt ảnh từ URL này — thử lưu ảnh về máy rồi tải lên', 'error');
            }
        });

        // STEP 3: Load image — ALWAYS prefer dataUrl to avoid CORS tainted canvas
        async function loadImageSafe() {
            if (imageUrl.startsWith('data:')) {
                imgEl.removeAttribute('crossorigin');
                imgEl.src = imageUrl;
                return;
            }

            if (imageUrl.startsWith('http') && window.fetchImageViaBackground) {
                try {
                    const dataUrl = await fetchImageViaBackground(imageUrl);
                    if (dataUrl) {
                        imgEl.removeAttribute('crossorigin');
                        imgEl.src = dataUrl;
                        return;
                    }
                } catch (err) {
                    console.warn('[Fitly Crop] Background fetch failed, trying direct load:', err.message);
                }
            }

            imgEl.setAttribute('crossorigin', 'anonymous');
            imgEl.onerror = () => {
                imgEl.removeAttribute('crossorigin');
                imgEl.src = imageUrl;
            };
            imgEl.src = imageUrl;
        }

        imgEl.onload = () => {
            // Reset zoom on new image
            applyZoom(1);
            initializeCropBox(imgEl, cropBox, zoomInner);
            setupCropInteraction(cropBox, zoomInner);
        };

        loadImageSafe();
    });
}

// ==========================================
// CROP BOX INITIALIZATION
// ==========================================

/**
 * initializeCropBox — Set default crop box position (center 65% of image)
 */
function initializeCropBox(imgEl, cropBox, container) {
    const containerRect = container.getBoundingClientRect();
    const imgRect = imgEl.getBoundingClientRect();

    const containerW = containerRect.width;
    const containerH = imgRect.height;

    // Default crop: center 65% width, 70% height
    const cropW = containerW * 0.65;
    const cropH = containerH * 0.70;
    const cropX = (containerW - cropW) / 2;
    const cropY = (containerH - cropH) / 2;

    cropBox.style.left = `${cropX}px`;
    cropBox.style.top = `${cropY}px`;
    cropBox.style.width = `${cropW}px`;
    cropBox.style.height = `${cropH}px`;
}

// ==========================================
// CROP INTERACTION (Drag + Resize)
// ==========================================

function setupCropInteraction(cropBox, container) {
    let isDragging = false;
    let isResizing = false;
    let resizeDir = '';
    let startX = 0, startY = 0;
    let startLeft = 0, startTop = 0, startWidth = 0, startHeight = 0;

    const MIN_SIZE = 50;

    function getConstraints() {
        const containerRect = container.getBoundingClientRect();
        const imgEl = container.querySelector('img');
        const imgRect = imgEl.getBoundingClientRect();
        return {
            maxW: containerRect.width,
            maxH: imgRect.height,
            offsetX: containerRect.left,
            offsetY: containerRect.top,
        };
    }

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    // Pointer down on crop box → start move or resize
    cropBox.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();

        const handle = e.target.closest('.fitly-crop-handle');
        const boxRect = cropBox.getBoundingClientRect();

        startX = e.clientX;
        startY = e.clientY;
        startLeft = cropBox.offsetLeft;
        startTop = cropBox.offsetTop;
        startWidth = boxRect.width;
        startHeight = boxRect.height;

        if (handle) {
            isResizing = true;
            resizeDir = handle.dataset.dir;
        } else {
            isDragging = true;
        }

        cropBox.setPointerCapture(e.pointerId);
    });

    cropBox.addEventListener('pointermove', (e) => {
        if (!isDragging && !isResizing) return;
        e.preventDefault();

        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const { maxW, maxH } = getConstraints();

        if (isDragging) {
            // Move crop box
            const newLeft = clamp(startLeft + dx, 0, maxW - startWidth);
            const newTop = clamp(startTop + dy, 0, maxH - startHeight);
            cropBox.style.left = `${newLeft}px`;
            cropBox.style.top = `${newTop}px`;
        }

        if (isResizing) {
            let newLeft = startLeft;
            let newTop = startTop;
            let newWidth = startWidth;
            let newHeight = startHeight;

            // Resize based on direction
            if (resizeDir.includes('e')) {
                newWidth = clamp(startWidth + dx, MIN_SIZE, maxW - startLeft);
            }
            if (resizeDir.includes('w')) {
                const maxDx = startWidth - MIN_SIZE;
                const actualDx = clamp(dx, -startLeft, maxDx);
                newLeft = startLeft + actualDx;
                newWidth = startWidth - actualDx;
            }
            if (resizeDir.includes('s')) {
                newHeight = clamp(startHeight + dy, MIN_SIZE, maxH - startTop);
            }
            if (resizeDir.includes('n')) {
                const maxDy = startHeight - MIN_SIZE;
                const actualDy = clamp(dy, -startTop, maxDy);
                newTop = startTop + actualDy;
                newHeight = startHeight - actualDy;
            }

            cropBox.style.left = `${newLeft}px`;
            cropBox.style.top = `${newTop}px`;
            cropBox.style.width = `${newWidth}px`;
            cropBox.style.height = `${newHeight}px`;
        }
    });

    cropBox.addEventListener('pointerup', (e) => {
        isDragging = false;
        isResizing = false;
        resizeDir = '';
        cropBox.releasePointerCapture(e.pointerId);
    });

    cropBox.addEventListener('lostpointercapture', () => {
        isDragging = false;
        isResizing = false;
        resizeDir = '';
    });
}

// ==========================================
// PERFORM CROP — Canvas export
// ==========================================

/**
 * performCrop — Cắt vùng ảnh đã chọn và export thành JPEG dataUrl
 *
 * @param {HTMLImageElement} imgEl - Ảnh gốc đã load
 * @param {HTMLElement} cropBox - Crop box element
 * @param {HTMLElement} imageArea - Container chứa ảnh
 * @returns {string} - JPEG dataUrl của vùng ảnh đã crop
 */
function performCrop(imgEl, cropBox, container) {
    // STEP 1: Tính tỷ lệ giữa ảnh gốc và ảnh hiển thị
    const displayedW = imgEl.clientWidth;
    const displayedH = imgEl.clientHeight;
    const naturalW = imgEl.naturalWidth;
    const naturalH = imgEl.naturalHeight;

    const scaleX = naturalW / displayedW;
    const scaleY = naturalH / displayedH;

    // STEP 2: Lấy vị trí crop box relative to container (zoom inner)
    const cropLeft = cropBox.offsetLeft;
    const cropTop = cropBox.offsetTop;
    const cropWidth = cropBox.offsetWidth;
    const cropHeight = cropBox.offsetHeight;

    // STEP 3: Convert sang pixel coordinates trên ảnh gốc
    const srcX = Math.round(cropLeft * scaleX);
    const srcY = Math.round(cropTop * scaleY);
    const srcW = Math.round(cropWidth * scaleX);
    const srcH = Math.round(cropHeight * scaleY);

    // STEP 4: Vẽ vùng crop lên canvas mới
    const canvas = document.createElement('canvas');
    canvas.width = srcW;
    canvas.height = srcH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imgEl, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);

    // STEP 5: Export JPEG (quality 0.85 — good balance size/quality)
    return canvas.toDataURL('image/jpeg', 0.80);
}

// ==========================================
// EXPOSE
// ==========================================

window.showImageCropModal = showImageCropModal;
