/**
 * File: manage_outfit_slots.js
 * Purpose: Render & manage outfit slots grid UI — 5 category slots with dropdown picker
 * Layer: Presentation
 *
 * Data Contract:
 * - Input: state.selectedItems, state.recentClothing
 * - Output: Updates DOM outfit slots grid + triggers toggleClothingSelection
 *
 * Flow:
 * 1. renderOutfitSlotsGrid → sync 5 slots with state.selectedItems
 * 2. openSlotDropdown(category) → show dropdown with filtered items
 * 3. selectItemFromSlot → call toggleClothingSelection with correct category
 * 4. removeItemFromSlot → deselect item, re-render
 *
 * Allowed Deps: state, toggleClothingSelection, openUploadClothingModal, renderClothingHistory
 */

// ==========================================
// CONSTANTS
// ==========================================

const SLOT_CATEGORIES = ['top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessories'];

const CATEGORY_LABELS = {
    top: 'Áo',
    bottom: 'Quần',
    dress: 'Váy/Đầm',
    outerwear: 'Áo khoác',
    shoes: 'Giày',
    accessories: 'Phụ kiện'
};

// ==========================================
// PRIVATE STATE
// ==========================================

let _activeDropdownCategory = null;

function _getSelectedItemsForCategory(category) {
    if (category === 'accessories') {
        return state.selectedItems.filter(item => item.category === category);
    }

    const item = state.selectedItems.find(i => i.category === category);
    return item ? [item] : [];
}

function _isSameItem(a, b) {
    if (!a || !b) return false;
    if (a.id && b.id && a.id === b.id) return true;
    if (a.imageUrl && b.imageUrl && a.imageUrl === b.imageUrl) return true;
    return false;
}

function _renderAccessoryStack(stackEl, badgeEl, items) {
    if (!stackEl || !badgeEl) return;

    const previewItems = items.slice(0, 3);
    stackEl.innerHTML = previewItems.map((item, index) => `
        <img
            class="slot-stack-thumb slot-stack-thumb-${index}"
            src="${item.imageUrl}"
            alt="${item.name || 'Accessory'}"
            loading="lazy"
            referrerpolicy="no-referrer">
    `).join('');

    stackEl.classList.toggle('hidden', previewItems.length === 0);

    if (items.length > 1) {
        badgeEl.textContent = `+${items.length}`;
        badgeEl.classList.remove('hidden');
    } else {
        badgeEl.textContent = '';
        badgeEl.classList.add('hidden');
    }
}

function _syncActiveSlotUI(category = null) {
    const grid = document.getElementById('outfit-slots-grid');
    if (!grid) return;

    grid.querySelectorAll('.outfit-slot-btn.active').forEach(btn => btn.classList.remove('active'));
    if (!category) return;

    const activeBtn = grid.querySelector(`.outfit-slot-btn[data-slot-category="${category}"]`);
    activeBtn?.classList.add('active');
}

// ==========================================
// RENDER OUTFIT SLOTS GRID
// ==========================================

/**
 * renderOutfitSlotsGrid — Sync 5 slot UI with state.selectedItems
 * Called after: toggleClothingSelection, loadSelectedItems, updateUI
 */
function renderOutfitSlotsGrid() {
    const grid = document.getElementById('outfit-slots-grid');
    if (!grid) return;

    const slots = grid.querySelectorAll('.outfit-slot');

    let filledCount = 0;

    slots.forEach(slotEl => {
        const category = slotEl.dataset.slotCategory;
        if (!category) return;

        const btn = slotEl.querySelector('.outfit-slot-btn');
        const removeBtn = slotEl.querySelector('.slot-remove-btn');
        const emptyDiv = slotEl.querySelector('.outfit-slot-empty');
        const filledDiv = slotEl.querySelector('.outfit-slot-filled');
        const thumbImg = slotEl.querySelector('.slot-thumb');
        const stackEl = slotEl.querySelector('.slot-thumb-stack');
        const countBadge = slotEl.querySelector('.slot-count-badge');

        const selectedItems = _getSelectedItemsForCategory(category);
        const selectedItem = selectedItems[0];

        if (selectedItem && thumbImg) {
            // Filled state
            const isAccessorySlot = category === 'accessories';
            thumbImg.src = selectedItem.imageUrl;
            thumbImg.alt = isAccessorySlot
                ? selectedItems.map(item => item.name || 'Accessory').join(', ')
                : (selectedItem.name || category);
            thumbImg.classList.toggle('hidden', isAccessorySlot);
            filledDiv?.classList.remove('hidden');
            emptyDiv?.classList.add('hidden');
            btn?.classList.add('has-item');
            removeBtn?.classList.remove('hidden');
            filledCount++;

            if (isAccessorySlot) {
                _renderAccessoryStack(stackEl, countBadge, selectedItems);
            } else {
                stackEl?.classList.add('hidden');
                if (stackEl) stackEl.innerHTML = '';
                countBadge?.classList.add('hidden');
                if (countBadge) countBadge.textContent = '';
            }

            // Error fallback for broken images
            thumbImg.onerror = function () {
                if (this.dataset.retried) return;
                this.dataset.retried = 'true';
                // Try CORS proxy
                if (window.fetchImageViaBackground && this.src.startsWith('http')) {
                    fetchImageViaBackground(this.src).then(dataUrl => {
                        if (dataUrl) this.src = dataUrl;
                    }).catch(() => { });
                }
            };
        } else {
            // Empty state
            filledDiv?.classList.add('hidden');
            emptyDiv?.classList.remove('hidden');
            btn?.classList.remove('has-item');
            removeBtn?.classList.add('hidden');
            if (thumbImg) {
                thumbImg.src = '';
                thumbImg.alt = '';
                thumbImg.classList.remove('hidden');
                delete thumbImg.dataset.retried;
            }
            if (stackEl) {
                stackEl.innerHTML = '';
                stackEl.classList.add('hidden');
            }
            if (countBadge) {
                countBadge.textContent = '';
                countBadge.classList.add('hidden');
            }
        }
    });

    // Update counter
    const countEl = document.getElementById('outfit-slot-count');
    if (countEl) countEl.textContent = filledCount;

    // Keep active border in sync with currently opened dropdown
    _syncActiveSlotUI(_activeDropdownCategory);
}

// ==========================================
// SLOT DROPDOWN — Open/Close
// ==========================================

/**
 * openSlotDropdown — Show dropdown panel with items for given category
 */
function openSlotDropdown(category) {
    const panel = document.getElementById('slot-dropdown-panel');
    if (!panel) return;

    _activeDropdownCategory = category;
    _syncActiveSlotUI(category);

    // Update title
    const titleEl = document.getElementById('slot-dropdown-title');
    if (titleEl) {
        titleEl.textContent = CATEGORY_LABELS[category] || category;
    }

    // Filter items from recentClothing that match this category and are not hidden
    const items = (state.recentClothing || []).filter(item => {
        const itemCat = item.category || 'top';
        const itemKey = item.id || item.imageUrl;
        const isHidden = typeof hiddenClothingIds !== 'undefined'
            ? hiddenClothingIds.has(itemKey)
            : false;
        return itemCat === category && !isHidden;
    });

    const itemsContainer = document.getElementById('slot-dropdown-items');
    const emptyContainer = document.getElementById('slot-dropdown-empty');
    const headerUploadBtn = document.getElementById('slot-dropdown-upload-btn');

    if (items.length === 0) {
        // Show empty state — hide header upload (empty state has its own)
        if (itemsContainer) itemsContainer.classList.add('hidden');
        if (emptyContainer) emptyContainer.classList.remove('hidden');
        if (headerUploadBtn) headerUploadBtn.style.display = 'none';
    } else {
        // Render items grid
        if (emptyContainer) emptyContainer.classList.add('hidden');
        if (headerUploadBtn) headerUploadBtn.style.display = '';
        if (itemsContainer) {
            itemsContainer.classList.remove('hidden');

            const selectedItems = _getSelectedItemsForCategory(category);

            itemsContainer.innerHTML = items.map(item => {
                const isSelected = selectedItems.some(selectedItem => _isSameItem(selectedItem, item));
                return `
                    <div class="slot-dropdown-item ${isSelected ? 'selected' : ''}"
                         data-url="${item.imageUrl}"
                         data-id="${item.id || ''}"
                         data-source-url="${item.sourceUrl || ''}"
                         data-name="${item.name || 'Item'}"
                         data-sub-category="${item.subCategory || item.sub_category || ''}"
                         title="${item.name || 'Item'}">
                        <img src="${item.imageUrl}" alt="${item.name || 'Item'}" loading="lazy"
                             referrerpolicy="no-referrer">
                    </div>
                `;
            }).join('');

            // Click handlers for items
            itemsContainer.querySelectorAll('.slot-dropdown-item').forEach(el => {
                el.addEventListener('click', () => {
                    const url = el.dataset.url;
                    const id = el.dataset.id;
                    const sourceUrl = el.dataset.sourceUrl;
                    const name = el.dataset.name;
                    const subCategory = el.dataset.subCategory;

                    selectItemFromSlot({
                        id: id || `slot-${Date.now()}`,
                        imageUrl: url,
                        name: name,
                        category: category,
                        sourceUrl: sourceUrl,
                        subCategory: subCategory || undefined,
                        sub_category: subCategory || undefined,
                    });
                });
            });
        }
    }

    // Show panel
    panel.classList.remove('hidden');
    
    // Position the arrow
    setTimeout(() => {
        const grid = document.getElementById('outfit-slots-grid');
        const activeSlot = grid?.querySelector(`.outfit-slot[data-slot-category="${category}"]`);
        if (activeSlot && panel) {
            const slotRect = activeSlot.getBoundingClientRect();
            const panelRect = panel.getBoundingClientRect();
            let arrowPos = (slotRect.left + slotRect.width / 2) - panelRect.left;
            arrowPos = Math.max(24, Math.min(panelRect.width - 24, arrowPos));
            panel.style.setProperty('--arrow-pos', `${arrowPos}px`);
        }
    }, 10);

    // Auto-close when clicking outside
    setTimeout(() => {
        document.addEventListener('click', _closeDropdownOnOutsideClick);
    }, 50);
}

function closeSlotDropdown() {
    const panel = document.getElementById('slot-dropdown-panel');
    if (panel) panel.classList.add('hidden');
    _activeDropdownCategory = null;
    _syncActiveSlotUI(null);
    document.removeEventListener('click', _closeDropdownOnOutsideClick);
}

function _closeDropdownOnOutsideClick(e) {
    const panel = document.getElementById('slot-dropdown-panel');
    if (!panel || panel.classList.contains('hidden')) return;

    // Don't close if clicking inside panel
    if (panel.contains(e.target)) return;

    // Don't close if clicking a slot button (it will reopen)
    if (e.target.closest('.outfit-slot-btn')) return;

    closeSlotDropdown();
}

// ==========================================
// SELECT / REMOVE ITEM FROM SLOT
// ==========================================

function selectItemFromSlot(item) {
    const isAccessorySlot = item.category === 'accessories';
    if (!isAccessorySlot) {
        // First, remove any existing item of the same category
        const existingIdx = state.selectedItems.findIndex(i => i.category === item.category);
        if (existingIdx > -1) {
            state.selectedItems.splice(existingIdx, 1);
        }
    }

    // Use toggleClothingSelection to add (it handles all the logic)
    if (window.toggleClothingSelection) {
        toggleClothingSelection(item);
    }

    if (isAccessorySlot) {
        renderOutfitSlotsGrid();
        openSlotDropdown(item.category);
        return;
    }

    // Close dropdown
    closeSlotDropdown();

    // Re-render slots
    renderOutfitSlotsGrid();
}

function removeItemFromSlot(category) {
    const removedItems = category === 'accessories'
        ? state.selectedItems.filter(i => i.category === category)
        : state.selectedItems.filter(i => i.category === category).slice(0, 1);

    if (removedItems.length > 0) {
        state.selectedItems = state.selectedItems.filter(i => i.category !== category);

        // Update main display image
        if (removedItems.some(item => state.clothingImage === item.imageUrl)) {
            const primaryCategories = ['dress', 'top'];
            const newPrimary = state.selectedItems.find(i => primaryCategories.includes(i.category))
                || state.selectedItems[0];
            state.clothingImage = newPrimary?.imageUrl || null;
            state.clothingSourceUrl = newPrimary?.sourceUrl || null;
        }

        showToast(`${getCategoryLabel(category)} — đã bỏ chọn`, 'info');
        if (window.saveSelectedItems) saveSelectedItems();
        if (window.updateUI) updateUI();
    }

    renderOutfitSlotsGrid();
}

// ==========================================
// INIT — Event Listeners
// ==========================================

function initOutfitSlots() {
    const grid = document.getElementById('outfit-slots-grid');
    if (!grid) return;

    grid.querySelectorAll('.outfit-slot').forEach(slotEl => {
        const category = slotEl.dataset.slotCategory;
        const btn = slotEl.querySelector('.outfit-slot-btn');
        const removeBtn = slotEl.querySelector('.slot-remove-btn');
        if (!category || !btn) return;

        // Slot button clicks → open dropdown
        btn.addEventListener('click', (e) => {
            // Quick upload shortcut: click "+" icon in an empty slot
            if (e.target.closest('.slot-plus')) {
                e.preventDefault();
                e.stopPropagation();
                if (window.openUploadClothingModal) {
                    openUploadClothingModal({
                        presetCategory: category,
                        autoSelectSlot: true,
                    });
                }
                return;
            }

            // Toggle dropdown
            if (_activeDropdownCategory === category) {
                closeSlotDropdown();
            } else {
                openSlotDropdown(category);
            }
        });

        removeBtn?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            removeItemFromSlot(category);
        });
    });

    // Dropdown filter button
    document.getElementById('slot-dropdown-filter-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof showToast === 'function') {
            showToast('Tính năng lọc sẽ sớm ra mắt', 'info');
        }
    });

    // Dropdown upload button → open upload modal with preset category
    document.getElementById('slot-dropdown-upload-btn')?.addEventListener('click', () => {
        if (window.openUploadClothingModal) {
            openUploadClothingModal({
                presetCategory: _activeDropdownCategory,
                autoSelectSlot: true,
            });
        }
        closeSlotDropdown();
    });

    // Empty state upload button
    const emptyUploadBtn = document.querySelector('.slot-dropdown-upload-empty-btn');
    if (emptyUploadBtn) {
        emptyUploadBtn.addEventListener('click', () => {
            if (window.openUploadClothingModal) {
                openUploadClothingModal({
                    presetCategory: _activeDropdownCategory,
                    autoSelectSlot: true,
                });
            }
            closeSlotDropdown();
        });
    }

    // Initial render
    renderOutfitSlotsGrid();
}

// ==========================================
// EXPOSE
// ==========================================

window.renderOutfitSlotsGrid = renderOutfitSlotsGrid;
window.openSlotDropdown = openSlotDropdown;
window.closeSlotDropdown = closeSlotDropdown;
window.selectItemFromSlot = selectItemFromSlot;
window.removeItemFromSlot = removeItemFromSlot;
window.initOutfitSlots = initOutfitSlots;
