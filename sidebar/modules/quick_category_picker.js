/**
 * File: quick_category_picker.js
 * Purpose: Lightweight inline category picker shown when captured image has no metadata
 *          (e.g., region capture, image picker mode) — forces user to classify before try-on.
 * Layer: Presentation (Sidebar Modal)
 * Domain: Image Capture → [category selection] → [try-on flow]
 *
 * Data Contract:
 * - Input:  { imageUrl, originalUrl, sourceUrl } — captured image without category metadata
 * - Output: Promise<{ category: string, isOwned: boolean }|null> — selection or null if cancelled
 *
 * Flow:
 * 1. showQuickCategoryPicker(imageUrl) → render modal with image preview + category chips
 * 2. User taps category chip → resolve promise with category string
 * 3. User taps close/backdrop → resolve promise with null (cancelled)
 *
 * Edge Cases:
 * - Multiple rapid calls → previous modal dismissed before showing new one
 * - Image fails to load → show placeholder icon
 */

let _quickPickerResolve = null;
let _quickPickerModal = null;

const QUICK_PICKER_CATEGORIES = [
    { key: 'top', emoji: '👕', labelKey: 'upload_modal.categories.top', fallback: 'Áo' },
    { key: 'bottom', emoji: '👖', labelKey: 'upload_modal.categories.bottom', fallback: 'Quần' },
    { key: 'dress', emoji: '👗', labelKey: 'upload_modal.categories.dress', fallback: 'Váy/Đầm' },
    { key: 'outerwear', emoji: '🧥', labelKey: 'upload_modal.categories.outerwear', fallback: 'Áo khoác' },
    { key: 'shoes', emoji: '👟', labelKey: 'upload_modal.categories.shoes', fallback: 'Giày' },
    { key: 'accessories', emoji: '👜', labelKey: 'upload_modal.categories.accessories', fallback: 'Phụ kiện' },
];

/**
 * Show quick category picker and wait for user selection.
 * @param {string} imageUrl — preview image URL (can be data:, blob:, or http)
 * @returns {Promise<{ category: string, isOwned: boolean }|null>} — selection object or null if cancelled
 */
function showQuickCategoryPicker(imageUrl) {
    // Dismiss any existing picker first
    dismissQuickCategoryPicker(null);

    return new Promise((resolve) => {
        _quickPickerResolve = resolve;
        _quickPickerModal = _createPickerModal(imageUrl);
        document.body.appendChild(_quickPickerModal);

        // Animate in
        requestAnimationFrame(() => {
            _quickPickerModal.classList.add('visible');
        });
    });
}

function dismissQuickCategoryPicker(result) {
    if (_quickPickerModal) {
        _quickPickerModal.classList.remove('visible');
        setTimeout(() => {
            _quickPickerModal?.remove();
            _quickPickerModal = null;
        }, 200);
    }
    if (_quickPickerResolve) {
        _quickPickerResolve(result);
        _quickPickerResolve = null;
    }
}

function _createPickerModal(imageUrl) {
    const overlay = document.createElement('div');
    overlay.className = 'quick-category-picker-overlay';
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) dismissQuickCategoryPicker(null);
    });

    const card = document.createElement('div');
    card.className = 'quick-category-picker-card';

    // Header
    const header = document.createElement('div');
    header.className = 'qcp-header';
    header.innerHTML = `
        <div class="qcp-title">
            <span class="qcp-icon">🏷️</span>
            <h3>${_t('quick_category_picker.title', 'Đây là loại gì?')}</h3>
        </div>
        <button class="icon-btn-plain qcp-close-btn" type="button">
            <span class="material-symbols-outlined">close</span>
        </button>
    `;
    header.querySelector('.qcp-close-btn').addEventListener('click', () => {
        dismissQuickCategoryPicker(null);
    });

    // Image preview (compact)
    const preview = document.createElement('div');
    preview.className = 'qcp-preview';
    const img = document.createElement('img');
    img.className = 'qcp-preview-img';
    img.src = imageUrl || '';
    img.alt = 'Preview';
    img.onerror = () => {
        img.style.display = 'none';
        preview.innerHTML = '<span class="material-symbols-outlined qcp-preview-placeholder">image</span>';
    };
    preview.appendChild(img);

    // Subtitle
    const subtitle = document.createElement('p');
    subtitle.className = 'qcp-subtitle';
    subtitle.textContent = _t('quick_category_picker.subtitle', 'Chọn loại để AI thay đồ chính xác hơn');

    // Category chips
    const chipsContainer = document.createElement('div');
    chipsContainer.className = 'qcp-chips';

    // Category chips — now select but don't dismiss
    let _pickerSelectedCategory = null;
    let _pickerIsOwned = true;

    for (const cat of QUICK_PICKER_CATEGORIES) {
        const chip = document.createElement('button');
        chip.className = 'qcp-chip';
        chip.type = 'button';
        chip.dataset.category = cat.key;
        chip.innerHTML = `${cat.emoji} <span>${_t(cat.labelKey, cat.fallback)}</span>`;
        chip.addEventListener('click', () => {
            _pickerSelectedCategory = cat.key;
            chipsContainer.querySelectorAll('.qcp-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            confirmBtn.disabled = false;
        });
        chipsContainer.appendChild(chip);
    }

    // Ownership toggle row
    const ownershipRow = document.createElement('div');
    ownershipRow.className = 'ownership-toggle-row';
    ownershipRow.innerHTML = `
        <p class="ownership-toggle-label">${_t('ownership_prompt.label', 'Bạn đã có đồ này chưa?')}</p>
        <div class="ownership-toggle-btns">
            <button class="ownership-toggle-btn active" data-owned="true" type="button">
                <span>${_t('ownership_prompt.owned', '✓ Đồ đã có')}</span>
            </button>
            <button class="ownership-toggle-btn" data-owned="false" type="button">
                <span>${_t('ownership_prompt.not_owned', '🛒 Chưa có')}</span>
            </button>
        </div>
    `;
    const ownerBtns = ownershipRow.querySelectorAll('.ownership-toggle-btn');
    ownerBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            _pickerIsOwned = btn.dataset.owned === 'true';
            ownerBtns.forEach(b => b.classList.toggle('active', b === btn));
        });
    });

    // Confirm button
    const confirmBtn = document.createElement('button');
    confirmBtn.className = 'btn btn-primary btn-full qcp-confirm-btn';
    confirmBtn.type = 'button';
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = `<span class="material-symbols-outlined">check</span> <span>${_t('wardrobe_modal.confirm', 'Lưu vào tủ đồ')}</span>`;
    confirmBtn.addEventListener('click', () => {
        if (_pickerSelectedCategory) {
            dismissQuickCategoryPicker({ category: _pickerSelectedCategory, isOwned: _pickerIsOwned });
        }
    });

    card.appendChild(header);
    card.appendChild(preview);
    card.appendChild(subtitle);
    card.appendChild(chipsContainer);
    card.appendChild(ownershipRow);
    card.appendChild(confirmBtn);
    overlay.appendChild(card);

    return overlay;
}

/**
 * Helper: translate key with fallback
 */
function _t(key, fallback) {
    return (typeof t === 'function' ? t(key) : null) || fallback;
}

// Expose to window
window.showQuickCategoryPicker = showQuickCategoryPicker;
window.dismissQuickCategoryPicker = dismissQuickCategoryPicker;
