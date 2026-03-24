/**
 * File: handle_upload_clothing_modal.js
 * Purpose: Modal cho phép user upload ảnh quần áo trực tiếp từ device hoặc paste URL vào tủ đồ
 * Layer: Presentation
 *
 * Data Contract:
 * - Input: File từ device hoặc URL ảnh
 * - Output: Gửi UPLOAD_CLOTHING_TO_WARDROBE message đến background với base64 image + category
 *
 * Flow:
 * 1. openUploadClothingModal() → show modal với 2 tab (Upload / URL)
 * 2. User chọn file HOẶC paste URL → preview + validate
 * 3. User chọn category chip → enable save button
 * 4. User confirm → convert to base64 → gửi UPLOAD_CLOTHING_TO_WARDROBE → toast success → đóng modal
 *
 * Edge Cases:
 * - File quá lớn (>10MB) → báo lỗi
 * - File không phải ảnh → báo lỗi
 * - URL không hợp lệ → báo lỗi
 * - Ảnh kích thước quá nhỏ → cảnh báo (non-blocking)
 * - User chưa đăng nhập → yêu cầu đăng nhập
 */

// ==========================================
// CONSTANTS
// ==========================================

const UPLOAD_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const UPLOAD_MIN_WIDTH = 100;
const UPLOAD_MIN_HEIGHT = 100;
const UPLOAD_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const UPLOAD_SLOT_CATEGORIES = new Set(['top', 'bottom', 'dress', 'shoes', 'accessories']);

// ==========================================
// STATE
// ==========================================

let _uploadBase64 = null;
let _uploadSelectedCategory = null;
let _uploadActiveTab = 'upload'; // 'upload' | 'url'
let _uploadContext = {
    targetCategory: null,
    autoSelectSlot: false,
    onUploaded: null,
};

function _isDomEventLike(value) {
    return !!value
        && typeof value === 'object'
        && typeof value.preventDefault === 'function'
        && ('target' in value || 'currentTarget' in value);
}

function _normalizeUploadCategory(category) {
    if (typeof category !== 'string') return null;
    const normalized = category.trim().toLowerCase();

    const aliasMap = {
        ao: 'top',
        top: 'top',
        shirt: 'top',
        tshirt: 'top',
        quan: 'bottom',
        bottom: 'bottom',
        pants: 'bottom',
        trousers: 'bottom',
        vay: 'dress',
        dam: 'dress',
        dress: 'dress',
        giay: 'shoes',
        shoes: 'shoes',
        sneaker: 'shoes',
        phukien: 'accessories',
        accessory: 'accessories',
        accessories: 'accessories',
    };

    const mapped = aliasMap[normalized] || normalized;
    return UPLOAD_SLOT_CATEGORIES.has(mapped) ? mapped : null;
}

function _resolveUploadOpenContext(input) {
    const defaultCtx = {
        targetCategory: null,
        autoSelectSlot: false,
        onUploaded: null,
    };

    if (!input || _isDomEventLike(input)) {
        return defaultCtx;
    }

    if (typeof input === 'string') {
        return {
            ...defaultCtx,
            targetCategory: _normalizeUploadCategory(input),
        };
    }

    if (typeof input === 'object') {
        const category =
            _normalizeUploadCategory(input.presetCategory)
            || _normalizeUploadCategory(input.targetCategory)
            || _normalizeUploadCategory(input.category);

        return {
            ...defaultCtx,
            targetCategory: category,
            autoSelectSlot: !!input.autoSelectSlot,
            onUploaded: typeof input.onUploaded === 'function' ? input.onUploaded : null,
        };
    }

    return defaultCtx;
}

function _toSlotItem(rawItem, fallbackCategory) {
    if (!rawItem) return null;
    const imageUrl = rawItem.imageUrl || rawItem.image_url;
    if (!imageUrl) return null;

    return {
        id: rawItem.id || `uploaded-${Date.now()}`,
        imageUrl,
        name: rawItem.name || 'Uploaded Item',
        category: _normalizeUploadCategory(rawItem.category) || fallbackCategory || 'top',
        sourceUrl: rawItem.sourceUrl || rawItem.source_url || '',
        saved: true,
    };
}

// ==========================================
// OPEN / CLOSE MODAL
// ==========================================

function openUploadClothingModal(presetCategory) {
    const openCtx = _resolveUploadOpenContext(presetCategory);

    _uploadBase64 = null;
    _uploadSelectedCategory = null;
    _uploadActiveTab = 'upload';
    _uploadContext = openCtx;

    const modal = document.getElementById('upload-clothing-modal');
    if (!modal) return;

    // Reset UI
    _resetUploadModal();

    // If preset category is provided (from slot dropdown), auto-select it
    if (openCtx.targetCategory) {
        _selectUploadCategory(openCtx.targetCategory);
    }

    // Show modal
    modal.classList.remove('hidden');
    requestAnimationFrame(() => {
        modal.classList.add('visible');
    });
}

function closeUploadClothingModal() {
    const modal = document.getElementById('upload-clothing-modal');
    if (!modal) return;

    modal.classList.remove('visible');
    setTimeout(() => {
        modal.classList.add('hidden');
        _uploadBase64 = null;
        _uploadSelectedCategory = null;
        _uploadContext = { targetCategory: null, autoSelectSlot: false, onUploaded: null };
        _resetUploadModal();
    }, 250);
}

function _resetUploadModal() {
    // Reset preview
    const previewImg = document.getElementById('upload-preview-img');
    const previewPlaceholder = document.getElementById('upload-preview-placeholder');
    if (previewImg) { previewImg.src = ''; previewImg.classList.add('hidden'); }
    if (previewPlaceholder) previewPlaceholder.classList.remove('hidden');

    // Reset file input
    const fileInput = document.getElementById('upload-clothing-file-input');
    if (fileInput) fileInput.value = '';

    // Reset URL input
    const urlInput = document.getElementById('upload-clothing-url-input');
    if (urlInput) urlInput.value = '';

    // Reset category chips
    const chips = document.querySelectorAll('#upload-clothing-modal .upload-category-chip');
    chips.forEach(chip => chip.classList.remove('active'));

    // Reset button
    _updateUploadSaveButton();

    // Reset tabs
    _switchUploadTab('upload');

    // Hide loading
    const loadingOverlay = document.getElementById('upload-loading-overlay');
    if (loadingOverlay) loadingOverlay.classList.add('hidden');

    // Hide error
    const errorBanner = document.getElementById('upload-error-banner');
    if (errorBanner) errorBanner.classList.add('hidden');
}

// ==========================================
// TAB SWITCHING
// ==========================================

function _switchUploadTab(tab) {
    _uploadActiveTab = tab;
    const uploadTab = document.getElementById('upload-tab-upload');
    const urlTab = document.getElementById('upload-tab-url');
    const uploadContentEl = document.getElementById('upload-content-upload');
    const urlContentEl = document.getElementById('upload-content-url');
    const tabBtnUpload = document.getElementById('upload-tab-btn-upload');
    const tabBtnUrl = document.getElementById('upload-tab-btn-url');

    if (tab === 'upload') {
        uploadContentEl?.classList.remove('hidden');
        urlContentEl?.classList.add('hidden');
        tabBtnUpload?.classList.add('active');
        tabBtnUrl?.classList.remove('active');
    } else {
        uploadContentEl?.classList.add('hidden');
        urlContentEl?.classList.remove('hidden');
        tabBtnUpload?.classList.remove('active');
        tabBtnUrl?.classList.add('active');
    }
}

// ==========================================
// FILE PICKER
// ==========================================

function _handleFileSelect(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!UPLOAD_ACCEPTED_TYPES.includes(file.type)) {
        _showUploadError('Chỉ hỗ trợ ảnh JPG, PNG, WebP hoặc GIF.');
        return;
    }

    // Validate file size
    if (file.size > UPLOAD_MAX_FILE_SIZE) {
        _showUploadError('Ảnh quá lớn (tối đa 10MB). Vui lòng chọn ảnh nhỏ hơn.');
        return;
    }

    _hideUploadError();

    const reader = new FileReader();
    reader.onload = (e) => {
        const base64 = e.target.result;
        _setUploadPreview(base64);
        _uploadBase64 = base64;
        _updateUploadSaveButton();
    };
    reader.onerror = () => {
        _showUploadError('Không thể đọc file. Vui lòng thử lại.');
    };
    reader.readAsDataURL(file);
}

// ==========================================
// URL PASTE
// ==========================================

async function _handleUrlSubmit() {
    const urlInput = document.getElementById('upload-clothing-url-input');
    const url = urlInput?.value?.trim();

    if (!url) {
        _showUploadError('Vui lòng nhập URL ảnh.');
        return;
    }

    // Validate URL format
    try {
        new URL(url);
    } catch {
        _showUploadError('URL không hợp lệ. Vui lòng nhập đường dẫn ảnh đúng định dạng.');
        return;
    }

    _hideUploadError();
    _showUploadLoading(true);

    try {
        // Fetch qua background để bypass CORS
        const result = await chrome.runtime.sendMessage({
            type: 'FETCH_IMAGE_FOR_CACHE',
            imageUrl: url
        });

        if (!result?.success || !result.base64) {
            throw new Error(result?.error || 'Không thể tải ảnh');
        }

        _setUploadPreview(result.base64);
        _uploadBase64 = result.base64;
        _updateUploadSaveButton();
    } catch (err) {
        console.error('[Fitly] URL fetch error:', err);
        _showUploadError('Không thể tải ảnh từ URL này. Kiểm tra lại đường dẫn hoặc thử upload trực tiếp.');
    } finally {
        _showUploadLoading(false);
    }
}

// ==========================================
// PREVIEW
// ==========================================

function _setUploadPreview(base64) {
    const previewImg = document.getElementById('upload-preview-img');
    const placeholder = document.getElementById('upload-preview-placeholder');

    if (previewImg) {
        previewImg.src = base64;
        previewImg.classList.remove('hidden');
        previewImg.onload = () => {
            // Validate dimensions after load
            if (previewImg.naturalWidth < UPLOAD_MIN_WIDTH || previewImg.naturalHeight < UPLOAD_MIN_HEIGHT) {
                _showUploadError(`Ảnh quá nhỏ (${previewImg.naturalWidth}×${previewImg.naturalHeight}px). Nên dùng ảnh tối thiểu 100×100px.`);
            }
        };
    }
    if (placeholder) placeholder.classList.add('hidden');
}

// ==========================================
// CATEGORY SELECTION
// ==========================================

function _selectUploadCategory(category) {
    const normalizedCategory = _normalizeUploadCategory(category);
    _uploadSelectedCategory = normalizedCategory;
    const chips = document.querySelectorAll('#upload-clothing-modal .upload-category-chip');
    chips.forEach(chip => {
        chip.classList.toggle('active', !!normalizedCategory && chip.dataset.category === normalizedCategory);
    });
    _updateUploadSaveButton();
}

function _updateUploadSaveButton() {
    const btn = document.getElementById('confirm-upload-clothing-btn');
    if (!btn) return;
    btn.disabled = !_uploadBase64 || !_normalizeUploadCategory(_uploadSelectedCategory);
}

// ==========================================
// SUBMIT — UPLOAD TO WARDROBE
// ==========================================

async function _confirmUploadClothing() {
    const chosenCategory = _normalizeUploadCategory(_uploadSelectedCategory);
    if (!_uploadBase64 || !chosenCategory) return;
    const uploadContext = { ..._uploadContext };

    const btn = document.getElementById('confirm-upload-clothing-btn');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-symbols-outlined spin-icon">progress_activity</span> Đang lưu...';
    }

    try {
        const result = await chrome.runtime.sendMessage({
            type: 'UPLOAD_CLOTHING_TO_WARDROBE',
            data: {
                base64Image: _uploadBase64,
                name: 'Uploaded Item',
                category: chosenCategory,
            }
        });

        if (result?.success) {
            const uploadedItem = _toSlotItem(result.item, uploadContext.targetCategory || chosenCategory);
            closeUploadClothingModal();

            const categoryLabels = {
                top: 'Áo', bottom: 'Quần', dress: 'Váy/Đầm',
                shoes: 'Giày', accessories: 'Phụ kiện'
            };
            const catLabel = categoryLabels[chosenCategory] || chosenCategory;

            if (typeof showToast === 'function') {
                showToast(`✅ Đã upload vào tủ đồ (${catLabel})`, 'success');
            }

            // Reload local clothing source để item mới xuất hiện trong slot dropdown + wardrobe grid
            if (typeof loadRecentClothing === 'function') {
                await loadRecentClothing();
            } else if (uploadedItem) {
                // Fallback nhẹ: upsert local state nếu loadRecentClothing chưa available
                state.recentClothing = state.recentClothing || [];
                const exists = state.recentClothing.some(i => i.id === uploadedItem.id || i.imageUrl === uploadedItem.imageUrl);
                if (!exists) {
                    state.recentClothing.unshift({
                        ...uploadedItem,
                        timestamp: Date.now(),
                        sourceType: 'upload',
                    });
                }
            }

            // Nếu upload từ slot cụ thể → tự gán item vừa upload vào đúng ô
            if (uploadContext.autoSelectSlot && uploadedItem && typeof window.selectItemFromSlot === 'function') {
                const targetCategory = uploadContext.targetCategory || chosenCategory;
                selectItemFromSlot({ ...uploadedItem, category: targetCategory });
            }

            if (uploadContext.onUploaded && uploadedItem) {
                try {
                    uploadContext.onUploaded(uploadedItem);
                } catch (cbErr) {
                    console.warn('[UploadModal] onUploaded callback failed:', cbErr.message);
                }
            }

            // Refresh wardrobe grid nếu đang mở
            if (typeof renderWardrobeGrid === 'function') {
                renderWardrobeGrid();
            }
            if (typeof renderQuickWardrobeCarousel === 'function') {
                renderQuickWardrobeCarousel();
            }
        } else if (result?.requireLogin) {
            closeUploadClothingModal();
            if (typeof showToast === 'function') {
                showToast('🔐 Vui lòng đăng nhập để upload vào tủ đồ', 'warning');
            }
            if (typeof showLoginSection === 'function') {
                showLoginSection();
            }
        } else {
            const errMsg = result?.error || 'Không thể lưu. Vui lòng thử lại.';
            _showUploadError(errMsg);
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<span class="material-symbols-outlined">cloud_upload</span> Lưu vào tủ đồ';
            }
        }
    } catch (err) {
        console.error('[Fitly] Upload clothing error:', err);
        _showUploadError('Lỗi kết nối. Vui lòng thử lại.');
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-symbols-outlined">cloud_upload</span> Lưu vào tủ đồ';
        }
    }
}

// ==========================================
// ERROR / LOADING UI
// ==========================================

function _showUploadError(message) {
    const banner = document.getElementById('upload-error-banner');
    const text = document.getElementById('upload-error-text');
    if (!banner) return;
    if (text) text.textContent = message;
    banner.classList.remove('hidden');
}

function _hideUploadError() {
    const banner = document.getElementById('upload-error-banner');
    if (banner) banner.classList.add('hidden');
}

function _showUploadLoading(show) {
    const overlay = document.getElementById('upload-loading-overlay');
    if (overlay) overlay.classList.toggle('hidden', !show);
}

// ==========================================
// INITIALIZATION
// ==========================================

function initUploadClothingModal() {
    // Close button
    const closeBtn = document.getElementById('close-upload-modal-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeUploadClothingModal);

    // Backdrop click
    const modal = document.getElementById('upload-clothing-modal');
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeUploadClothingModal();
        });
    }

    // Tab buttons
    const tabBtnUpload = document.getElementById('upload-tab-btn-upload');
    const tabBtnUrl = document.getElementById('upload-tab-btn-url');
    if (tabBtnUpload) tabBtnUpload.addEventListener('click', () => _switchUploadTab('upload'));
    if (tabBtnUrl) tabBtnUrl.addEventListener('click', () => _switchUploadTab('url'));

    // File input
    const fileInput = document.getElementById('upload-clothing-file-input');
    if (fileInput) fileInput.addEventListener('change', _handleFileSelect);

    // Drop zone click → trigger file input
    const dropZone = document.getElementById('upload-drop-zone');
    if (dropZone) {
        dropZone.addEventListener('click', () => fileInput?.click());

        // Drag & drop support
        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('drag-over');
        });
        dropZone.addEventListener('dragleave', () => {
            dropZone.classList.remove('drag-over');
        });
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');
            const file = e.dataTransfer?.files?.[0];
            if (file) {
                // Create a synthetic event for _handleFileSelect
                const dt = new DataTransfer();
                dt.items.add(file);
                if (fileInput) {
                    fileInput.files = dt.files;
                    fileInput.dispatchEvent(new Event('change'));
                }
            }
        });
    }

    // URL submit button
    const urlSubmitBtn = document.getElementById('upload-url-submit-btn');
    if (urlSubmitBtn) urlSubmitBtn.addEventListener('click', _handleUrlSubmit);

    // URL input enter key
    const urlInput = document.getElementById('upload-clothing-url-input');
    if (urlInput) {
        urlInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') _handleUrlSubmit();
        });
    }

    // Category chips
    const chips = document.querySelectorAll('#upload-clothing-modal .upload-category-chip');
    chips.forEach(chip => {
        chip.addEventListener('click', () => _selectUploadCategory(chip.dataset.category));
    });

    // Confirm button
    const confirmBtn = document.getElementById('confirm-upload-clothing-btn');
    if (confirmBtn) confirmBtn.addEventListener('click', _confirmUploadClothing);

    // Upload button in wardrobe header
    const uploadBtn = document.getElementById('wardrobe-upload-btn');
    if (uploadBtn) uploadBtn.addEventListener('click', openUploadClothingModal);

    // Upload button in main clothing section (quick add)
    const quickUploadBtn = document.getElementById('quick-upload-clothing-btn');
    if (quickUploadBtn) quickUploadBtn.addEventListener('click', openUploadClothingModal);
}

// Expose ra window
window.openUploadClothingModal = openUploadClothingModal;
window.closeUploadClothingModal = closeUploadClothingModal;
window.initUploadClothingModal = initUploadClothingModal;
