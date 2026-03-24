/**
 * File: outfit_history.js
 * Purpose: Quản lý outfit history — persistence, CRUD, rendering danh sách outfits đã tạo.
 * Layer: Application (Sidebar Module)
 *
 * Dependencies: Sử dụng các global từ sidebar: state, showToast, t(), showLoading,
 * renderResultThumbnails, showResultInline, renderSelectedBubbles, updateTryOnButton,
 * fixBrokenImage, getTimeAgo.
 *
 * Flow:
 * 1. loadHiddenOutfitIds → đọc từ localStorage
 * 2. renderCreatedOutfitsList → fetch outfits từ background, render cards
 * 3. hideOutfit / remixOutfit / toggleShowHiddenOutfits → user actions
 */

// ============================================================================
// OUTFIT HISTORY PERSISTENCE
// ============================================================================

function saveHiddenOutfitIds() {
    try {
        localStorage.setItem('fitly_hidden_outfit_ids', JSON.stringify(state.hiddenOutfitIds || []));
    } catch (e) { /* storage full — silently ignore */ }
}

function loadHiddenOutfitIds() {
    try {
        const raw = localStorage.getItem('fitly_hidden_outfit_ids');
        state.hiddenOutfitIds = raw ? JSON.parse(raw) : [];
    } catch (e) {
        state.hiddenOutfitIds = [];
    }
}

// ============================================================================
// OUTFIT HISTORY ACTIONS
// ============================================================================

/**
 * Move outfit to trash (soft-delete via API).
 * @param {string} id - Outfit ID
 */
async function hideOutfit(id) {
    try {
        // Find outfit image URL for tombstone (prevents resurrection from tryon_history)
        const outfitCard = document.querySelector(`.horizontal-outfit-card[data-id="${id}"]`);
        const imageUrl = outfitCard?.querySelector('img')?.src || null;

        const response = await chrome.runtime.sendMessage({
            type: 'DELETE_OUTFIT',
            data: { id, imageUrl }
        });

        if (response?.success) {
            // Remove from state.results to prevent ghost entries and resurrection
            if (state.results) {
                const normalizeUrl = (url) => {
                    if (!url) return '';
                    try { const p = new URL(url); return p.origin + p.pathname; }
                    catch { return url; }
                };
                const deletedNormalized = imageUrl ? normalizeUrl(imageUrl) : null;
                state.results = state.results.filter(r => {
                    if (String(r.id) === String(id)) return false;
                    if (deletedNormalized && r.imageUrl && normalizeUrl(r.imageUrl) === deletedNormalized) return false;
                    return true;
                });
                if (window.saveResults) saveResults();
            }

            renderCreatedOutfitsList();

            // Sync gallery thumbnails to reflect removed item
            if (window.renderResultThumbnails) renderResultThumbnails();

            // Hide inline result if currently viewing the deleted outfit
            if (state.currentResultId && String(state.currentResultId) === String(id)) {
                const inlineSection = document.getElementById('inline-result-section');
                if (inlineSection && !inlineSection.classList.contains('hidden')) {
                    inlineSection.classList.add('hidden');
                }
            }

            showToast(t('all_outfits.moved_to_trash') || 'Đã chuyển vào thùng rác', 'success');
        } else {
            throw new Error(response?.error || 'Unknown error');
        }
    } catch (err) {
        console.error('[Fitly] hideOutfit failed:', err);
        showToast(t('all_outfits.delete_error') || 'Không thể ẩn outfit', 'error');
    }
}

/**
 * Remix an outfit — load clothing image back into try-on state.
 * @param {{ id: string, result_image_url: string, clothing_image_url: string, name: string }} outfit
 */
function remixOutfit(outfit) {
    const clothingUrl = outfit.clothing_image_url;
    if (!clothingUrl) {
        showToast(t('remix_no_clothing') || 'Không tìm thấy ảnh quần áo của outfit này', 'warning');
        return;
    }

    // STEP 1: Set clothing image in state
    state.clothingImage = clothingUrl;
    state.clothingSourceUrl = null;

    // STEP 2: Reset selected items and add this as the first item
    state.selectedItems = [{
        id: `remix_${outfit.id}`,
        imageUrl: clothingUrl,
        category: 'top',
        name: outfit.name || 'Remixed'
    }];

    // STEP 3: Update UI - clothing image display
    const clothingImg = document.getElementById('clothing-image');
    const clothingPlaceholder = document.getElementById('clothing-placeholder');
    if (clothingImg) {
        clothingImg.src = clothingUrl;
        clothingImg.classList.remove('hidden');
    }
    if (clothingPlaceholder) clothingPlaceholder.classList.add('hidden');

    // STEP 4: Update selected bubbles & try-on button
    if (window.renderSelectedBubbles) renderSelectedBubbles();
    if (window.updateTryOnButton) updateTryOnButton();

    // STEP 5: Scroll into mix-match section smoothly
    const mixSection = document.querySelector('.mix-match-wrapper');
    if (mixSection) mixSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

    showToast(t('outfit_remixed') || `Đã tải lại outfit "${outfit.name || 'Outfit'}" để phối lại`, 'success');
}

/**
 * Toggle showing hidden outfits in the list.
 */
function toggleShowHiddenOutfits() {
    state.showHiddenOutfits = !state.showHiddenOutfits;
    renderCreatedOutfitsList();
}

// ============================================================================
// RENDER
// ============================================================================

async function renderCreatedOutfitsList() {
    const listContainer = document.getElementById('created-outfits-list');
    const section = document.getElementById('created-outfits-list-section');
    if (!listContainer || !section) return;

    // Auth guard: không hiển thị outfit khi chưa đăng nhập
    if (!state.authenticated) {
        section.classList.add('hidden');
        listContainer.innerHTML = '';
        return;
    }

    try {
        const response = await chrome.runtime.sendMessage({ type: 'GET_OUTFITS', data: { limit: 20 } });

        if (response?.success && response.outfits?.length > 0) {
            const visibleOutfits = response.outfits;

            section.classList.remove('hidden');
            listContainer.innerHTML = '';

            visibleOutfits.forEach(outfit => {

                const card = document.createElement('div');
                card.className = 'horizontal-outfit-card';
                card.dataset.id = outfit.id;

                // Image
                const img = document.createElement('img');
                img.src = outfit.result_image_url;
                img.alt = outfit.name || 'Outfit';
                img.loading = 'lazy';
                img.onerror = function () {
                    if (window.fixBrokenImage) fixBrokenImage(this);
                };

                // Name
                const nameEl = document.createElement('div');
                nameEl.className = 'outfit-card-name';
                nameEl.textContent = outfit.name || 'Outfit';

                // Timestamp
                const timeEl = document.createElement('div');
                timeEl.className = 'outfit-card-time';
                const ts = outfit.created_at ? new Date(outfit.created_at) : null;
                timeEl.textContent = ts ? getTimeAgo(ts.getTime()) : '';

                // Action overlay (hide + remix buttons)
                const actionsEl = document.createElement('div');
                actionsEl.className = 'outfit-card-actions';

                // Source badge (AI vs Web)
                const badgeEl = document.createElement('div');
                const isExternal = outfit.source_type === 'external';
                badgeEl.className = `outfit-source-badge ${isExternal ? 'outfit-source-badge--web' : 'outfit-source-badge--ai'}`;
                badgeEl.textContent = isExternal ? 'Web' : 'AI';

                // Remix button
                const remixBtn = document.createElement('button');
                remixBtn.className = 'outfit-remix-btn';
                remixBtn.title = t('remix_outfit') || 'Phối lại';
                remixBtn.innerHTML = '<span class="material-symbols-outlined">shuffle</span>';
                remixBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    remixOutfit(outfit);
                });

                // Trash button (soft-delete)
                const hideBtn = document.createElement('button');
                hideBtn.className = 'outfit-hide-btn';
                hideBtn.title = t('move_to_trash') || 'Cho vào thùng rác';
                hideBtn.innerHTML = '<span class="material-symbols-outlined">delete</span>';
                hideBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    card.classList.add('outfit-hiding');
                    setTimeout(() => hideOutfit(String(outfit.id)), 300);
                });

                actionsEl.appendChild(remixBtn);
                actionsEl.appendChild(hideBtn);

                // Click card to view inline + restore state cho Regenerate
                card.addEventListener('click', () => {
                    // STEP 1: Đảm bảo outfit có trong state.results để Regenerate có data
                    const existingResult = state.results.find(r => r.id === outfit.id);
                    if (!existingResult) {
                        state.results.unshift({
                            id: outfit.id,
                            name: outfit.name,
                            imageUrl: outfit.result_image_url,
                            clothingUrl: outfit.clothing_image_url || null,
                            modelUrl: outfit.model_image_url || null,
                            sourceUrl: null,
                            timestamp: outfit.created_at ? new Date(outfit.created_at).getTime() : Date.now()
                        });
                    }

                    // STEP 2: Set state để Regenerate có thể lấy data
                    state.currentResultId = outfit.id;

                    showResultInline({
                        imageUrl: outfit.result_image_url,
                        id: outfit.id,
                        name: outfit.name,
                        modelUrl: outfit.model_image_url || null,
                        clothingUrl: outfit.clothing_image_url || null
                    });
                });

                card.appendChild(img);
                card.appendChild(badgeEl);
                card.appendChild(actionsEl);
                card.appendChild(nameEl);
                card.appendChild(timeEl);
                listContainer.appendChild(card);
            });

        } else {
            section.classList.add('hidden');
        }
    } catch (error) {
        console.error('[renderCreatedOutfitsList] Error:', error);
    }
}

// Expose ra window
window.saveHiddenOutfitIds = saveHiddenOutfitIds;
window.loadHiddenOutfitIds = loadHiddenOutfitIds;
window.hideOutfit = hideOutfit;
window.remixOutfit = remixOutfit;
window.toggleShowHiddenOutfits = toggleShowHiddenOutfits;
window.renderCreatedOutfitsList = renderCreatedOutfitsList;
