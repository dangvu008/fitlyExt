/**
 * File: manage_wardrobe_page.js
 * Purpose: Logic cho trang Wardrobe thống nhất — Quần áo + Outfits + Yêu thích + Thùng rác
 * Layer: Presentation
 *
 * Input: state.recentClothing, wardrobeState (category, search, sort, activeTab)
 * Output: DOM wardrobe-section hiển thị grid quần áo hoặc outfits
 *
 * Flow:
 * 1. initWardrobe → setup event listeners (open/close/search/category/sort/tabs)
 * 2. openWardrobe(tab?) → hide mainContent, show wardrobeSection, switch to tab
 * 3. switchWardrobeTab → toggle clothing grid vs outfits grid
 * 4. renderWardrobeGrid → filter + sort state.recentClothing → render clothing HTML
 * 5. setupWardrobeGridDelegation → event delegation cho action buttons
 */

let wardrobeState = {
    category: 'all',
    search: '',
    sort: 'newest',
    activeTab: 'clothing', // clothing | outfits | collections
    ownership: 'all', // all | owned | not_owned
};

let currentWardrobeContext = null;

// Track visibility state before opening wardrobe
let wasInlineResultVisible_w = false;
let wasCreatedOutfitsVisible_w = false;

function initWardrobe() {
    const openBtn = document.getElementById('open-wardrobe-btn');
    const openQuickBtn = document.getElementById('quick-wardrobe-open-btn');
    const closeBtn = document.getElementById('close-wardrobe-btn');

    if (openBtn) openBtn.addEventListener('click', () => openWardrobe());
    if (openQuickBtn) openQuickBtn.addEventListener('click', () => openWardrobe());
    if (closeBtn) closeBtn.addEventListener('click', closeWardrobe);

    const searchToggleBtn = document.getElementById('wardrobe-search-toggle-btn');
    const wardrobeTools = document.getElementById('wardrobe-tools');
    if (searchToggleBtn && wardrobeTools) {
        searchToggleBtn.addEventListener('click', () => {
            wardrobeTools.classList.toggle('hidden');
            if (!wardrobeTools.classList.contains('hidden')) {
                document.getElementById('wardrobe-search')?.focus();
            }
        });
    }

    const searchInput = document.getElementById('wardrobe-search');
    const clearSearchBtn = document.getElementById('wardrobe-search-clear');

    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            wardrobeState.search = e.target.value.toLowerCase().trim();
            clearSearchBtn?.classList.toggle('hidden', !wardrobeState.search);
            // Global search: re-render active tab content
            if (wardrobeState.activeTab === 'clothing') {
                renderWardrobeGrid();
            }
            // TODO: Add outfits/collections filtering when their renderers support search
        });
    }

    if (clearSearchBtn) {
        clearSearchBtn.addEventListener('click', () => {
            if (searchInput) {
                searchInput.value = '';
                wardrobeState.search = '';
                clearSearchBtn.classList.add('hidden');
                // Global clear: re-render active tab content
                if (wardrobeState.activeTab === 'clothing') {
                    renderWardrobeGrid();
                }
            }
        });
    }

    const categoryTabs = document.querySelectorAll('.wardrobe-cat-tab');
    categoryTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            categoryTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            wardrobeState.category = tab.dataset.category;
            renderWardrobeGrid();
        });
    });

    // Ownership filter pills
    const ownershipPills = document.querySelectorAll('.ownership-pill');
    ownershipPills.forEach(pill => {
        pill.addEventListener('click', () => {
            ownershipPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            wardrobeState.ownership = pill.dataset.ownership;
            renderWardrobeGrid();
        });
    });

    const sortBtn = document.getElementById('wardrobe-sort-btn');
    if (sortBtn) {
        sortBtn.addEventListener('click', () => {
            wardrobeState.sort = wardrobeState.sort === 'newest' ? 'oldest' : 'newest';
            const icon = sortBtn.querySelector('.material-symbols-outlined');
            if (icon) {
                icon.style.transform = wardrobeState.sort === 'oldest' ? 'rotate(180deg)' : 'rotate(0deg)';
                icon.style.transition = 'transform 0.3s ease';
            }
            if (wardrobeState.activeTab === 'clothing') {
                renderWardrobeGrid();
            }
        });
    }

    // Setup top-level tab switching
    initWardrobeTabs();

    setupWardrobeGridDelegation();

    // Init collections events (Phase 2)
    initCollectionsEvents();

    // Setup Smart Header hide on scroll down
    setupWardrobeSmartHeader();
}

/**
 * Smart Header: Hide top header rows when scrolling down
 */
function setupWardrobeSmartHeader() {
    const wardrobeSection = document.getElementById('wardrobe-section');
    const scrollContainers = [
        document.getElementById('wardrobe-grid'),
        document.querySelector('.ao-grid-scroll'),
        document.getElementById('collections-grid')
    ];

    let lastScrollY = 0;
    
    scrollContainers.forEach(container => {
        if (!container) return;
        
        container.addEventListener('scroll', () => {
            const currentScrollY = container.scrollTop;
            // Only hide if we scrolled down beyond a small threshold
            if (currentScrollY > 50 && currentScrollY > lastScrollY + 5) {
                // Scrolling down
                wardrobeSection.classList.add('is-scrolling-down');
            } else if (currentScrollY < lastScrollY - 5 || currentScrollY <= 10) {
                // Scrolling up
                wardrobeSection.classList.remove('is-scrolling-down');
            }
            lastScrollY = currentScrollY;
        }, { passive: true });
    });
}

/**
 * Initialize top-level wardrobe tabs: Quần áo / Outfits / Yêu thích / Thùng rác
 */
function initWardrobeTabs() {
    const tabs = document.querySelectorAll('.wardrobe-seg-btn');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const tabName = tab.dataset.wtab;
            switchWardrobeTab(tabName);
        });
    });

    // Setup outfit sub-filter pills
    initOutfitSubFilters();
}

/**
 * Initialize outfit sub-filter pills (Tất cả / Yêu thích / Thùng rác)
 */
function initOutfitSubFilters() {
    const pills = document.querySelectorAll('.ao-stat-item');
    pills.forEach(pill => {
        pill.addEventListener('click', async () => {
            pills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            const filter = pill.dataset.ofilter;
            // Map to all-outfits tab name
            const outfitTab = filter === 'all' ? 'all' : filter;
            if (window.switchAllOutfitsTab) {
                await switchAllOutfitsTab(outfitTab);
            }
        });
    });
}

/**
 * Switch between wardrobe tabs
 * @param {'clothing'|'outfits'|'favorites'|'deleted'} tab
 */
async function switchWardrobeTab(tab) {
    wardrobeState.activeTab = tab;

    // Update segmented control UI
    const tabs = document.querySelectorAll('.wardrobe-seg-btn');
    tabs.forEach(t => {
        t.classList.toggle('active', t.dataset.wtab === tab);
    });

    const wardrobeGrid = document.getElementById('wardrobe-grid');
    const outfitsContainer = document.getElementById('wardrobe-outfits-container');
    const collectionsContainer = document.getElementById('wardrobe-collections-container');
    const emptyState = document.getElementById('wardrobe-empty');
    const uploadBtn = document.getElementById('wardrobe-upload-btn');
    const clothingFilters = document.getElementById('wardrobe-clothing-filters');

    // Search, filter, and sort are ALWAYS visible (global controls)

    if (tab === 'clothing') {
        // Show clothing grid
        wardrobeGrid?.classList.remove('hidden');
        clothingFilters?.classList.remove('hidden');
        outfitsContainer?.classList.add('hidden');
        emptyState?.classList.add('hidden');
        if (uploadBtn) uploadBtn.style.display = '';
        collectionsContainer?.classList.add('hidden');

        await loadRecentClothing();
        const countEl = document.getElementById('wardrobe-total-count');
        if (countEl) countEl.textContent = t('wardrobe_item_count', { count: state.recentClothing.length });
        renderWardrobeGrid();
    } else if (tab === 'collections') {
        // Show collections, hide others
        wardrobeGrid?.classList.add('hidden');
        clothingFilters?.classList.add('hidden');
        outfitsContainer?.classList.add('hidden');
        emptyState?.classList.add('hidden');
        if (uploadBtn) uploadBtn.style.display = 'none';
        collectionsContainer?.classList.remove('hidden');

        await renderCollectionsGrid();
    } else {
        // Show outfits grid
        wardrobeGrid?.classList.add('hidden');
        clothingFilters?.classList.add('hidden');
        outfitsContainer?.classList.remove('hidden');
        emptyState?.classList.add('hidden');
        if (uploadBtn) uploadBtn.style.display = 'none';
        collectionsContainer?.classList.add('hidden');

        // Reset sub-filter pills to "Tất cả"
        const pills = document.querySelectorAll('.ao-stat-item');
        pills.forEach(p => p.classList.toggle('active', p.dataset.ofilter === 'all'));

        // Load and render outfits
        if (window.initOutfitsView) {
            await initOutfitsView();
        } else if (window.loadAllOutfitsData && window.renderAllOutfitsGrid) {
            await loadAllOutfitsData();
            renderAllOutfitsGrid();
        }
    }
}

async function openWardrobe(tab) {
    const mainContent = document.getElementById('main-content');
    const wardrobeSection = document.getElementById('wardrobe-section');

    // Save visibility state before hiding
    const inlineResultEl = document.getElementById('inline-result-section');
    const createdOutfitsEl = document.getElementById('created-outfits-list-section');
    wasInlineResultVisible_w = inlineResultEl ? !inlineResultEl.classList.contains('hidden') : false;
    wasCreatedOutfitsVisible_w = createdOutfitsEl ? !createdOutfitsEl.classList.contains('hidden') : false;

    if (mainContent) mainContent.classList.add('hidden');
    if (inlineResultEl) inlineResultEl.classList.add('hidden');
    if (createdOutfitsEl) createdOutfitsEl.classList.add('hidden');

    if (wardrobeSection) {
        wardrobeSection.classList.remove('hidden');

        // Switch to requested tab (or default 'clothing')
        const targetTab = tab || 'clothing';
        await switchWardrobeTab(targetTab);

        if (targetTab === 'clothing') {
            renderQuickWardrobeCarousel();
        }
    }
}

function closeWardrobe() {
    const mainContent = document.getElementById('main-content');
    const wardrobeSection = document.getElementById('wardrobe-section');
    hideWardrobeContextMenu();
    if (wardrobeSection) wardrobeSection.classList.add('hidden');
    if (mainContent) mainContent.classList.remove('hidden');

    // Restore previously visible sections
    if (wasInlineResultVisible_w) {
        document.getElementById('inline-result-section')?.classList.remove('hidden');
    }
    if (wasCreatedOutfitsVisible_w) {
        document.getElementById('created-outfits-list-section')?.classList.remove('hidden');
    }
}

/**
 * Render Quick Wardrobe Carousel below the inline result
 * Hiển thị TẤT CẢ items từ state.recentClothing (cả wardrobe DB lẫn local)
 */
function renderQuickWardrobeCarousel() {
    const carouselContainer = document.getElementById('quick-wardrobe-carousel');
    if (!carouselContainer) return;

    // Unhide parent container (hidden on logout)
    const parentContainer = carouselContainer.closest('.quick-wardrobe-carousel-container');
    if (parentContainer) parentContainer.classList.remove('hidden');

    // STEP 1: Filter ALL items, only exclude hidden ones
    const visibleItems = state.recentClothing.filter(item => {
        const itemKey = item.id || item.imageUrl;
        const isHidden = typeof hiddenClothingIds !== 'undefined'
            ? hiddenClothingIds.has(itemKey)
            : false;
        return !isHidden;
    });

    // STEP 2: Show up to 20 most recent items
    const displayItems = visibleItems.slice(0, 20);

    if (displayItems.length === 0) {
        carouselContainer.innerHTML = `<span style="font-size: 11px; color: var(--color-foreground-muted); padding: 8px;">${t('item_history_empty', { default: 'Chưa có item nào' })}</span>`;
        return;
    }

    // STEP 3: Render each item with delete button + optional save button
    carouselContainer.innerHTML = displayItems.map(item => {
        const isSelected = state.selectedItems.some(i => i.imageUrl === item.imageUrl);
        const itemKey = item.id || item.imageUrl;
        const isSaved = item.saved === true;
        const cacheKey = item.cachedKey || item.id || '';
        return `
            <div class="quick-carousel-item ${isSelected ? 'selected' : ''}" data-item-key="${itemKey}" data-url="${item.imageUrl}" data-source-url="${item.sourceUrl || ''}" data-saved="${isSaved}" style="flex: 0 0 60px; height: 80px; border-radius: 8px; overflow: hidden; position: relative; cursor: pointer; border: 2px solid ${isSelected ? 'var(--color-primary)' : 'transparent'};">
                <img src="${(item.imageUrl && item.imageUrl.startsWith('data:image/') && item.imageUrl.endsWith('...')) ? '' : item.imageUrl}" alt="${item.name || 'Item'}" style="width: 100%; height: 100%; object-fit: cover;" loading="lazy" data-cache-key="${cacheKey}" referrerpolicy="no-referrer" data-original-url="${item.originalUrl || ''}">
                ${!isSaved ? `<button class="quick-carousel-save-btn" data-url="${item.imageUrl}" title="${t('clothing_history.save_to_collection', { default: 'Lưu vào tủ đồ' })}" style="position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: rgba(0,0,0,0.55); border: none; color: #ff6b6b; font-size: 11px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; z-index: 2; opacity: 0; transition: opacity 0.15s ease;">♥</button>` : ''}
                <button class="quick-carousel-delete-btn" data-item-key="${itemKey}" data-url="${item.imageUrl}" title="${t('delete', { default: 'Xoá' })}" style="position: absolute; top: 2px; right: 2px; width: 18px; height: 18px; border-radius: 50%; background: rgba(0,0,0,0.55); border: none; color: white; font-size: 11px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; z-index: 2; opacity: 0; transition: opacity 0.15s ease;">
                    <span class="material-symbols-outlined" style="font-size: 13px;">close</span>
                </button>
            </div>
        `;
    }).join('');

    // STEP 3.5: Attach image error handlers — fall back to cached image or hide broken items
    carouselContainer.querySelectorAll('img[data-cache-key]').forEach(img => {
        img.addEventListener('error', function () {
            const cacheKey = this.dataset.cacheKey;
            if (cacheKey && typeof loadCachedFallback === 'function') {
                loadCachedFallback(this, cacheKey).then(() => {
                    // If loadCachedFallback hid the image (no cache found), hide the entire carousel item
                    if (this.style.display === 'none') {
                        const parent = this.closest('.quick-carousel-item');
                        if (parent) parent.style.display = 'none';
                    }
                });
            } else {
                // No cache mechanism available — hide the broken item entirely
                const parent = this.closest('.quick-carousel-item');
                if (parent) parent.style.display = 'none';
            }
        }, { once: true });
    });

    // STEP 4: Attach click listeners — select, delete, or save
    carouselContainer.querySelectorAll('.quick-carousel-item').forEach((itemEl, idx) => {
        const deleteBtn = itemEl.querySelector('.quick-carousel-delete-btn');
        const saveBtn = itemEl.querySelector('.quick-carousel-save-btn');

        // Show/hide action buttons on hover
        itemEl.addEventListener('mouseenter', () => {
            if (deleteBtn) deleteBtn.style.opacity = '1';
            if (saveBtn) saveBtn.style.opacity = '1';
        });
        itemEl.addEventListener('mouseleave', () => {
            if (deleteBtn) deleteBtn.style.opacity = '0';
            if (saveBtn) saveBtn.style.opacity = '0';
        });

        // Delete button — permanently remove item
        if (deleteBtn) {
            deleteBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const key = deleteBtn.dataset.itemKey;
                const url = deleteBtn.dataset.url;
                if (window.deleteClothingFromHistory) {
                    await deleteClothingFromHistory(key, url);
                }
                renderQuickWardrobeCarousel();
            });
        }

        // Save button — add item to wardrobe
        if (saveBtn) {
            saveBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const url = saveBtn.dataset.url;
                if (window.saveClothingToWardrobe) {
                    await saveClothingToWardrobe(url);
                }
                renderQuickWardrobeCarousel();
            });
        }

        // Click item — select for try-on
        itemEl.addEventListener('click', () => {
            const item = displayItems[idx];
            state.clothingImage = item.imageUrl;
            state.clothingSourceUrl = item.sourceUrl || null;
            state.selectedItems = [{
                id: item.id || `item-${Date.now()}`,
                imageUrl: item.imageUrl,
                name: item.name,
                category: item.category || 'top',
                sourceUrl: item.sourceUrl,
                subCategory: item.subCategory || item.sub_category || undefined,
                sub_category: item.subCategory || item.sub_category || undefined,
            }];
            updateUI();

            // Highlight selected
            carouselContainer.querySelectorAll('.quick-carousel-item').forEach(el => {
                el.style.border = '2px solid transparent';
                el.classList.remove('selected');
            });
            itemEl.style.border = '2px solid var(--color-primary)';
            itemEl.classList.add('selected');
            
            // XÓA ẢNH RESULT VÀ CUỘN LÊN TOP ĐỂ USER THẤY QUẦN ÁO ĐÃ CHỌN
            if (typeof clearInlineResult === 'function') clearInlineResult();
            window.scrollTo({ top: 0, behavior: 'smooth' });

            if (state.modelImage && state.gemsBalance >= (window.GEM_COST_STANDARD || 5)) {
                showToast(t('press_t_to_try') || 'Nhấn T hoặc nút Thử đồ để xem kết quả', 'info');
            }
        });
    });
}

function renderWardrobeGrid() {
    const grid = document.getElementById('wardrobe-grid');
    const emptyState = document.getElementById('wardrobe-empty');
    if (!grid) return;
    hideWardrobeContextMenu();

    let filteredItems = state.recentClothing.filter(item => {
        if (wardrobeState.search) {
            const name = (item.name || '').toLowerCase();
            const source = (item.sourceUrl || '').toLowerCase();
            if (!name.includes(wardrobeState.search) && !source.includes(wardrobeState.search)) return false;
        }
        if (wardrobeState.category !== 'all') {
            if (item.category && item.category !== wardrobeState.category) return false;
        }
        // Ownership filter
        if (wardrobeState.ownership === 'owned') {
            if (!item.is_owned) return false;
        } else if (wardrobeState.ownership === 'not_owned') {
            if (item.is_owned) return false;
        }
        return true;
    });

    filteredItems.sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : (parseInt(a.id) || 0);
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : (parseInt(b.id) || 0);
        return wardrobeState.sort === 'newest' ? timeB - timeA : timeA - timeB;
    });

    const countEl = document.getElementById('wardrobe-total-count');
    if (countEl) countEl.textContent = t('wardrobe_item_count', { count: filteredItems.length });

    if (filteredItems.length === 0) {
        grid.innerHTML = '';
        if (emptyState) emptyState.classList.remove('hidden');
        return;
    }

    if (emptyState) emptyState.classList.add('hidden');

    grid.innerHTML = filteredItems.map(item => {
        const isSelected = state.selectedItems.some(i => i.imageUrl === item.imageUrl);
        const hasSourceUrl = item.sourceUrl && item.sourceUrl.startsWith('http');
        let poseLabel = item.name || t('clothing');
        if (item.category) poseLabel += ` • ${getCategoryLabel(item.category)}`;
        // Check hidden state using shared hiddenClothingIds (via window)
        const itemKey = item.id || item.imageUrl;
        const isHidden = typeof hiddenClothingIds !== 'undefined'
            ? hiddenClothingIds.has(itemKey)
            : false;

        // Bỏ render hoàn toàn nếu item đã bị ẩn (do xoá mẫu)
        if (isHidden) return '';

        const isSample = item.isSample;

        return `
            <div class="clothing-history-item ${isSelected ? 'selected' : ''}" title="${isSelected ? t('currently_selected') : t('clothing_history.select_tooltip')}" data-item-id="${item.id || ''}">
                <img src="${(item.imageUrl && item.imageUrl.startsWith('data:image/') && item.imageUrl.endsWith('...')) ? '' : item.imageUrl}" alt="${item.name || 'Clothing'}" loading="lazy" referrerpolicy="no-referrer" data-cache-key="${item.cachedKey || item.id || ''}" data-source-url="${item.sourceUrl || ''}" data-original-url="${item.originalUrl || ''}">
                
                <button class="clothing-fav-btn ${item.is_favorite ? 'favorited' : ''}" data-action="toggle-fav" data-item-id="${item.id || ''}" title="${item.is_favorite ? 'Bỏ yêu thích' : 'Yêu thích'}">
                    <span class="material-symbols-outlined">${item.is_favorite ? 'favorite' : 'favorite_border'}</span>
                </button>

                <div class="clothing-item-header">
                    ${item.category ? `<span class="category-pill">${getCategoryLabel(item.category)}</span>` : ''}
                    ${isSample ? `<span class="sample-pill">Mẫu</span>` : ''}
                </div>

                <button class="clothing-ownership-toggle ${item.is_owned ? 'is-owned' : 'is-wishlist'}" data-action="toggle-ownership" data-item-id="${item.id || ''}" title="${item.is_owned ? t('wardrobe_ownership.owned') : t('wardrobe_ownership.not_owned')}">
                    <span class="material-symbols-outlined">${item.is_owned ? 'check_circle' : 'shopping_bag'}</span>
                </button>

                <div class="clothing-item-center-action">
                    ${(() => {
                        const wasTried = typeof window.hasItemBeenTried !== 'undefined' ? window.hasItemBeenTried(item.imageUrl) : false;
                        const tryIcon = wasTried ? 'replay' : 'auto_fix_high';
                        const tryLabel = wasTried ? (t('try_on_button.try_again') || 'Thử Lại') : (t('try_on_button.try_now') || 'Thử Ngay');
                        return `<button class="clothing-try-btn ${wasTried ? 'was-tried' : ''}" data-action="quick-try" data-url="${item.imageUrl}" data-source-url="${item.sourceUrl || ''}" data-item-id="${item.id || ''}">
                            <span class="material-symbols-outlined">${tryIcon}</span> ${tryLabel}
                        </button>`;
                    })()}
                </div>

                <div class="thumbnail-overlay">
                    <span class="thumbnail-label" data-action="edit-name" data-item-id="${item.id || ''}" title="Double-click để sửa tên">${item.name || t('clothing')}</span>
                    ${(typeof window.hasItemBeenTried !== 'undefined' && window.hasItemBeenTried(item.imageUrl)) ? `<span class="clothing-badge sample-badge" style="background:var(--color-success, #4CAF50); color:white; padding:2px 4px; border-radius:4px; font-size:10px; margin-left:4px; line-height:1;">Đã thử</span>` : ''}
                </div>

                <div class="clothing-item-actions">
                    <button class="clothing-action-btn" data-action="suggest-style" data-item-id="${item.id}" title="${t('suggest_style') || 'Phối đồ'}">
                        <span class="material-symbols-outlined">magic_button</span>
                    </button>
                    <button class="clothing-action-btn" data-action="add-to-collection" data-item-id="${item.id}" title="Thêm vào BST">
                        <span class="material-symbols-outlined">library_add</span>
                    </button>
                    ${hasSourceUrl ? `
                    <button class="clothing-action-btn" data-action="visit" data-source-url="${item.sourceUrl}" title="${t('open_product')}">
                        <span class="material-symbols-outlined">open_in_new</span>
                    </button>` : ''}
                    <button class="clothing-action-btn delete-btn" data-action="delete" data-item-id="${item.id || ''}" data-url="${item.imageUrl}" title="${t('delete') || 'Xóa'}">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    grid.querySelectorAll('img[data-cache-key]').forEach(img => {
        img.addEventListener('error', async function () {
            const clothingId = this.closest('.clothing-history-item')?.dataset?.itemId;

            // Retry 1: Thử load thumbnail từ chrome.storage
            if (clothingId && !this.dataset.thumbnailTried) {
                this.dataset.thumbnailTried = 'true';
                try {
                    const thumbStore = await chrome.storage.local.get('clothing_thumbnails');
                    const thumb = thumbStore.clothing_thumbnails?.[clothingId];
                    if (thumb && this.src !== thumb) {
                        this.src = thumb;
                        return;
                    }
                } catch (_thumbErr) { /* best-effort */ }
            }

            const cacheKey = this.dataset.cacheKey;
            // Retry 2: thử load qua cache IndexedDB
            if (cacheKey && typeof loadCachedFallback === 'function' && !this.dataset.idbTried) {
                this.dataset.idbTried = 'true';
                loadCachedFallback(this, cacheKey);
            }
            // Retry 3: thử fetch qua background service worker (bypass CORS)
            else if (!this.dataset.retried && this.src && this.src.startsWith('http')) {
                this.dataset.retried = 'true';
                if (typeof fetchImageViaBackground === 'function') {
                    fetchImageViaBackground(this.src, this.dataset.sourceUrl || null).then(dataUrl => {
                        if (dataUrl) {
                            this.src = dataUrl;
                            this.style.opacity = '1';
                        }
                    }).catch(() => { });
                }
            }
            // Retry 3b: src is empty/broken → try originalUrl or sourceUrl via background
            else if (!this.dataset.originalTried) {
                this.dataset.originalTried = 'true';
                const origUrl = this.dataset.originalUrl || this.dataset.sourceUrl || '';
                if (origUrl && origUrl.startsWith('http') && typeof fetchImageViaBackground === 'function') {
                    fetchImageViaBackground(origUrl, this.dataset.sourceUrl || null).then(dataUrl => {
                        if (dataUrl) {
                            this.src = dataUrl;
                            this.style.opacity = '1';
                        }
                    }).catch(() => { });
                }
            }
        }, { once: false });
    });
}

function setupWardrobeGridDelegation() {
    const grid = document.getElementById('wardrobe-grid');
    if (!grid) return;

    grid.addEventListener('click', async (e) => {
        const actionBtn = e.target.closest('.clothing-action-btn[data-action], .clothing-try-btn[data-action], .clothing-fav-btn[data-action], .clothing-ownership-toggle[data-action]');
        if (actionBtn) {
            e.stopPropagation();
            const action = actionBtn.dataset.action;
            const url = actionBtn.dataset.url;
            const sourceUrl = actionBtn.dataset.sourceUrl;
            const itemId = actionBtn.dataset.itemId;

            if (action === 'quick-try') {
                closeWardrobe();
                await quickTryClothing(url, sourceUrl);
            } else if (action === 'suggest-style') {
                const item = state.recentClothing.find(i => i.id === itemId || i.imageUrl === url);
                if (item) handleStyleSuggestion(item);
            } else if (action === 'toggle-fav') {
                const itemId = actionBtn.dataset.itemId;
                if (itemId && itemId !== 'undefined') {
                    const res = await chrome.runtime.sendMessage({ type: 'TOGGLE_WARDROBE_FAVORITE', data: { itemId } });
                    if (res?.success) {
                        // Update local state
                        const localItem = state.recentClothing.find(i => i.id === itemId);
                        if (localItem) localItem.is_favorite = res.is_favorite;
                        renderWardrobeGrid();
                    }
                }
            } else if (action === 'edit-name') {
                const itemId = actionBtn.dataset.itemId;
                const card = actionBtn.closest('.clothing-history-item');
                if (itemId && itemId !== 'undefined' && card) {
                    _startInlineEdit(card, itemId, actionBtn.textContent.trim());
                }
            } else if (action === 'visit' && sourceUrl) {
                openProductPage(sourceUrl);
            } else if (action === 'add-to-collection') {
                if (typeof showCollectionPicker === 'function') {
                    showCollectionPicker(itemId, 'clothing');
                }
            } else if (action === 'delete') {
                await deleteClothingFromWardrobe(itemId, actionBtn.dataset.url || url);
            } else if (action === 'toggle-ownership') {
                await toggleWardrobeOwnership(itemId);
            }
            return;
        }

        const card = e.target.closest('.clothing-history-item');
        if (!card) return;
        
        const img = card.querySelector('img');
        if (img) {
            const item = state.recentClothing.find(i => i.imageUrl === img.getAttribute('src'));
            if (item) {
                toggleClothingSelection({
                    id: item.id || `item-${Date.now()}`,
                    imageUrl: item.imageUrl,
                    name: item.name,
                    category: item.category || 'top',
                    sourceUrl: item.sourceUrl,
                    subCategory: item.subCategory || item.sub_category || undefined,
                    sub_category: item.subCategory || item.sub_category || undefined,
                });
                renderWardrobeGrid();
            }
        }
    });
}

async function quickTryClothingFromWardrobe(url, source, id) {
    closeWardrobe();
    await quickTryClothing(url, source);
}

function getWardrobeItemByContext(itemId, url) {
    if (itemId && itemId !== 'undefined') {
        const byId = state.recentClothing.find(item => item.id === itemId);
        if (byId) return byId;
    }
    if (url) {
        return state.recentClothing.find(item => item.imageUrl === url);
    }
    return null;
}

function ensureWardrobeContextMenu() {
    let menu = document.getElementById('wardrobe-context-menu');
    if (menu) return menu;

    menu = document.createElement('div');
    menu.id = 'wardrobe-context-menu';
    menu.className = 'wardrobe-ctx-menu hidden';
    menu.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const item = ev.target.closest('.wardrobe-ctx-item');
        if (!item || item.classList.contains('disabled')) return;

        const action = item.dataset.action;
        const context = currentWardrobeContext;
        hideWardrobeContextMenu();

        if (action === 'toggle-ownership') {
            await toggleWardrobeOwnership(context?.itemId);
        } else if (action === 'delete') {
            await deleteClothingFromWardrobe(context?.itemId, context?.url);
        }
    });

    document.body.appendChild(menu);
    return menu;
}

function showWardrobeContextMenu(event, itemId, url) {
    const item = getWardrobeItemByContext(itemId, url);
    if (!item) return;

    const resolvedItemId = item.id || itemId || '';
    const ownershipDisabled = !resolvedItemId || resolvedItemId === 'undefined';
    currentWardrobeContext = {
        itemId: resolvedItemId,
        url: item.imageUrl || url || '',
    };

    const menu = ensureWardrobeContextMenu();
    menu.innerHTML = `
        <button class="wardrobe-ctx-item ${ownershipDisabled ? 'disabled' : ''}" data-action="toggle-ownership" type="button">
            <span class="material-symbols-outlined">${item.is_owned ? 'inventory_2' : 'bookmark_add'}</span>
            <span>${item.is_owned ? t('wardrobe_ownership.mark_not_owned') : t('wardrobe_ownership.mark_owned')}</span>
        </button>
        <button class="wardrobe-ctx-item danger" data-action="delete" type="button">
            <span class="material-symbols-outlined">delete</span>
            <span>${t('wardrobe_ownership.remove_from_wardrobe') || 'Xóa khỏi tủ đồ'}</span>
        </button>
    `;

    menu.classList.remove('hidden');
    menu.style.left = `${event.clientX}px`;
    menu.style.top = `${event.clientY}px`;

    const rect = menu.getBoundingClientRect();
    if (event.clientX + rect.width > window.innerWidth) {
        menu.style.left = `${window.innerWidth - rect.width - 10}px`;
    }
    if (event.clientY + rect.height > window.innerHeight) {
        menu.style.top = `${window.innerHeight - rect.height - 10}px`;
    }
}

function hideWardrobeContextMenu() {
    const menu = document.getElementById('wardrobe-context-menu');
    if (menu) menu.classList.add('hidden');
    currentWardrobeContext = null;
}

async function toggleWardrobeOwnership(itemId) {
    if (!itemId || itemId === 'undefined') return;

    const localItem = state.recentClothing.find(item => item.id === itemId);
    const newOwned = localItem ? !localItem.is_owned : true;
    const res = await chrome.runtime.sendMessage({
        type: 'UPDATE_WARDROBE_ITEM',
        data: { itemId, is_owned: newOwned }
    });

    if (res?.success) {
        if (localItem) localItem.is_owned = newOwned;
        renderWardrobeGrid();
        showToast(newOwned ? t('wardrobe_ownership.toggled_owned') : t('wardrobe_ownership.toggled_not_owned'), 'success');
    }
}

async function deleteClothingFromWardrobe(id, url) {
    const confirmed = await showConfirmDialog({
        type: 'delete',
        icon: '🗑️',
        title: t('delete_confirm') || 'Xóa khỏi tủ đồ?',
        message: t('delete_clothing_message') || 'Món đồ này sẽ bị xóa khỏi tủ đồ của bạn.',
        confirmText: t('delete') || 'Xóa',
        cancelText: t('close') || 'Hủy',
    });
    if (!confirmed) return;

    // Capture originalUrl for comprehensive tombstoning
    const localItem = state.recentClothing.find(i => i.imageUrl === url || i.id === id);
    const originalUrl = localItem?.originalUrl || localItem?.original_image_url || null;

    // STEP 1: Xoá từ Supabase DB nếu item có UUID id (không phải local-only)
    // Guard: id phải tồn tại, không rỗng, không phải "undefined" (string), và không phải local prefix
    if (id && id !== 'undefined' && !id.startsWith('clothing-') && !id.startsWith('wardrobe-') && !id.startsWith('sample-')) {
        try {
            const delRes = await chrome.runtime.sendMessage({
                type: 'DELETE_WARDROBE_ITEM',
                data: { itemId: id }
            });
            if (!delRes?.success) {
                // Warn nhưng KHÔNG return — vẫn tiếp tục xoá local để item biến mất khỏi UI
                console.warn('[Fitly] DB delete failed for wardrobe item:', id, delRes?.error);
            }
        } catch (dbErr) {
            console.warn('[Fitly] DB delete exception:', dbErr.message);
        }
    }

    if (id && id.startsWith('sample-')) {
        if (typeof toggleHideClothingItem === 'function') {
            await toggleHideClothingItem(id, url);
        }
    }

    // STEP 2: Xoá từ local storage (recent_clothing + demo_wardrobe)
    // Pass originalUrl for comprehensive tombstoning + DB fallback delete by URL
    await chrome.runtime.sendMessage({
        type: 'DELETE_RECENT_CLOTHING',
        data: { clothingId: id, imageUrl: url, originalUrl }
    });

    // STEP 3: Bỏ chọn nếu item đang được selected
    const selectedIdx = state.selectedItems.findIndex(i => i.imageUrl === url);
    if (selectedIdx > -1) {
        state.selectedItems.splice(selectedIdx, 1);
        saveSelectedItems();
    }
    if (state.clothingImage === url) {
        // Chuyển sang item khác hoặc clear
        if (state.selectedItems.length > 0) {
            state.clothingImage = state.selectedItems[0].imageUrl;
            state.clothingSourceUrl = state.selectedItems[0].sourceUrl;
        } else {
            state.clothingImage = null;
            state.clothingSourceUrl = null;
        }
    }

    // STEP 4: Reload & re-render
    await loadRecentClothing();
    updateUI();
    showToast(t('result_deleted') || 'Đã xoá', 'success');
    renderWardrobeGrid();
    renderQuickWardrobeCarousel();
    const countEl = document.getElementById('wardrobe-total-count');
    if (countEl) countEl.textContent = t('wardrobe_item_count', { count: state.recentClothing.length });
}

// Expose ra window
window.initWardrobe = initWardrobe;
window.openWardrobe = openWardrobe;
window.closeWardrobe = closeWardrobe;
window.renderWardrobeGrid = renderWardrobeGrid;
window.setupWardrobeGridDelegation = setupWardrobeGridDelegation;
window.quickTryClothingFromWardrobe = quickTryClothingFromWardrobe;
window.deleteClothingFromWardrobe = deleteClothingFromWardrobe;
window.renderQuickWardrobeCarousel = renderQuickWardrobeCarousel;
window.switchWardrobeTab = switchWardrobeTab;

document.addEventListener('click', hideWardrobeContextMenu);
document.addEventListener('scroll', hideWardrobeContextMenu, true);

// ==========================================
// INLINE EDIT HELPER
// ==========================================

function _startInlineEdit(card, itemId, currentName) {
    // Prevent double edit
    if (card.querySelector('.clothing-edit-inline')) return;

    const editWrap = document.createElement('div');
    editWrap.className = 'clothing-edit-inline';
    const input = document.createElement('input');
    input.className = 'clothing-edit-input';
    input.type = 'text';
    input.value = currentName;
    input.maxLength = 60;
    editWrap.appendChild(input);
    card.appendChild(editWrap);
    input.focus();
    input.select();

    const save = async () => {
        const newName = input.value.trim();
        editWrap.remove();
        if (newName && newName !== currentName) {
            await chrome.runtime.sendMessage({
                type: 'UPDATE_WARDROBE_ITEM',
                data: { itemId, name: newName }
            });
            const localItem = state.recentClothing.find(i => i.id === itemId);
            if (localItem) localItem.name = newName;
            renderWardrobeGrid();
        }
    };

    input.addEventListener('blur', save, { once: true });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
        if (e.key === 'Escape') { editWrap.remove(); }
    });
}

// ==========================================
// COLLECTIONS RENDERING (Phase 2)
// ==========================================

async function renderCollectionsGrid() {
    const grid = document.getElementById('collections-grid');
    const countEl = document.getElementById('collections-count');
    const detailView = document.getElementById('collection-detail-view');
    if (!grid) return;

    // Hide detail view when showing grid
    if (detailView) detailView.classList.add('hidden');
    grid.classList.remove('hidden');

    const res = await chrome.runtime.sendMessage({ type: 'GET_COLLECTIONS' });
    const collections = res?.collections || [];

    if (countEl) countEl.textContent = `${collections.length} bộ sưu tập`;

    if (collections.length === 0) {
        grid.innerHTML = `
            <div class="collections-empty" style="grid-column: span 2;">
                <span class="material-symbols-outlined">dashboard</span>
                <span class="collections-empty-text">Chưa có bộ sưu tập nào</span>
                <span class="collections-empty-text" style="font-size:11px;">Tạo bộ sưu tập để nhóm đồ theo ý muốn</span>
            </div>
        `;
        return;
    }

    grid.innerHTML = collections.map(col => `
        <div class="collection-card" data-collection-id="${col.id}">
            <button class="collection-card-delete" data-action="delete-collection" data-collection-id="${col.id}" title="Xóa">
                <span class="material-symbols-outlined">close</span>
            </button>
            <div>
                <div class="collection-card-emoji">${col.emoji || '📁'}</div>
                <div class="collection-card-name">${col.name}</div>
            </div>
            <div class="collection-card-count">${col.item_count || col.items?.length || 0} items</div>
        </div>
    `).join('');

    // Event delegation for collection cards
    grid.onclick = async (e) => {
        const deleteBtn = e.target.closest('[data-action="delete-collection"]');
        if (deleteBtn) {
            e.stopPropagation();
            const id = deleteBtn.dataset.collectionId;
            const confirmed = await showConfirmDialog({
                type: 'delete', icon: '🗑️',
                title: 'Xóa bộ sưu tập?',
                message: 'Bộ sưu tập sẽ bị xóa vĩnh viễn. Các item bên trong không bị ảnh hưởng.',
                confirmText: 'Xóa', cancelText: 'Hủy',
            });
            if (confirmed) {
                await chrome.runtime.sendMessage({ type: 'DELETE_COLLECTION', data: { id } });
                showToast('Đã xóa bộ sưu tập', 'success');
                await renderCollectionsGrid();
            }
            return;
        }

        const card = e.target.closest('.collection-card');
        if (card) {
            const colId = card.dataset.collectionId;
            await openCollectionDetail(colId, collections.find(c => c.id === colId));
        }
    };
}

async function openCollectionDetail(collectionId, colMeta) {
    const grid = document.getElementById('collections-grid');
    const detailView = document.getElementById('collection-detail-view');
    const title = document.getElementById('collection-detail-title');
    const itemsGrid = document.getElementById('collection-items-grid');
    if (!detailView || !itemsGrid) return;

    grid?.classList.add('hidden');
    detailView.classList.remove('hidden');
    if (title) title.textContent = `${colMeta?.emoji || '📁'} ${colMeta?.name || 'Collection'}`;

    const res = await chrome.runtime.sendMessage({ type: 'GET_COLLECTION_ITEMS', data: { collectionId } });
    const items = res?.items || [];

    if (items.length === 0) {
        itemsGrid.innerHTML = `
            <div class="collections-empty" style="grid-column: span 2;">
                <span class="material-symbols-outlined">inbox</span>
                <span class="collections-empty-text">Chưa có item nào trong bộ sưu tập này</span>
            </div>
        `;
        return;
    }

    itemsGrid.innerHTML = items.map(ci => {
        const item = ci.wardrobe_items || ci;
        const imgUrl = item.image_url || item.imageUrl || '';
        return `
            <div class="clothing-history-item" data-item-id="${ci.item_id || item.id}">
                <img src="${imgUrl}" alt="${item.name || 'Item'}" loading="lazy">
                <div class="thumbnail-overlay">
                    <span class="thumbnail-label">${item.name || 'Item'}</span>
                </div>
                <div class="clothing-item-actions">
                    <button class="clothing-action-btn delete-btn" data-action="remove-from-collection" data-item-id="${ci.item_id || item.id}" data-collection-id="${collectionId}" title="Bỏ khỏi bộ sưu tập">
                        <span class="material-symbols-outlined">remove_circle_outline</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    // Remove from collection delegation
    itemsGrid.onclick = async (e) => {
        const removeBtn = e.target.closest('[data-action="remove-from-collection"]');
        if (removeBtn) {
            e.stopPropagation();
            await chrome.runtime.sendMessage({
                type: 'REMOVE_FROM_COLLECTION',
                data: { collectionId: removeBtn.dataset.collectionId, itemId: removeBtn.dataset.itemId }
            });
            showToast('Đã bỏ khỏi bộ sưu tập', 'success');
            await openCollectionDetail(collectionId, colMeta);
        }
    };
}

function initCollectionsEvents() {
    // Create collection button
    const createBtn = document.getElementById('create-collection-btn');
    if (createBtn) {
        createBtn.addEventListener('click', async () => {
            const name = prompt('Tên bộ sưu tập:');
            if (!name?.trim()) return;
            const emojis = ['📁', '💎', '🌸', '🔥', '⭐', '🎨', '🏖️', '💼', '🎉', '👔'];
            const emoji = emojis[Math.floor(Math.random() * emojis.length)];
            const res = await chrome.runtime.sendMessage({ type: 'CREATE_COLLECTION', data: { name: name.trim(), emoji } });
            if (res?.success) {
                showToast(`Đã tạo: ${emoji} ${name.trim()}`, 'success');
                await renderCollectionsGrid();
            } else {
                showToast(res?.error || 'Không thể tạo', 'error');
            }
        });
    }

    // Back button in detail view
    const backBtn = document.getElementById('collection-back-btn');
    if (backBtn) {
        backBtn.addEventListener('click', () => {
            renderCollectionsGrid();
        });
    }
}

// --- STYLE SUGGESTIONS (NON-AI) ---
function handleStyleSuggestion(targetItem) {
    if (!targetItem || !targetItem.category || targetItem.category === 'all') {
        const msg = t('need_category_to_suggest') || 'Vui lòng phân loại danh mục (áo, quần, váy...) để phối đồ';
        if (typeof showToast === 'function') showToast(msg, 'warning');
        return;
    }
    
    // Switch to Mix & Match mode
    state.mixMatchMode = true;
    const toggleBtn = document.getElementById('mix-match-toggle');
    if (toggleBtn) {
        toggleBtn.classList.add('active');
    }
    try {
        chrome.storage.local.set({ fitly_mix_match_mode: true });
    } catch(e) {}
    
    // Clear current selections
    state.selectedItems = [];
    
    // Determine pairing needs
    const cat = targetItem.category;
    let needs = [];
    if (cat === 'top') needs = ['bottom', 'outerwear'];
    else if (cat === 'bottom') needs = ['top', 'outerwear'];
    else if (cat === 'dress') needs = ['outerwear'];
    else if (cat === 'outerwear') needs = ['top', 'bottom']; // default pairing
    else needs = ['top', 'bottom']; 
    
    const suggestedItems = [targetItem];
    
    // Find best matches from wardrobe
    needs.forEach(need => {
        const candidates = (state.recentClothing || []).filter(i => i.category === need && i.id !== targetItem.id);
        candidates.sort((a, b) => {
            if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
            const countA = a.tryCount || 0;
            const countB = b.tryCount || 0;
            if (countA !== countB) return countB - countA;
            const timeA = a.timestamp || parseInt(a.id || 0) || 0;
            const timeB = b.timestamp || parseInt(b.id || 0) || 0;
            return timeB - timeA;
        });
        
        if (candidates.length > 0) {
            // Pick a random one from the top 3 best matching candidates
            const topCandidates = candidates.slice(0, 3);
            const randomPick = topCandidates[Math.floor(Math.random() * topCandidates.length)];
            suggestedItems.push(randomPick);
        }
    });
    
    // Add to selection using pure array manipulation to skip mutual exclusion logic limits
    suggestedItems.forEach(item => {
        if (!item.id) item.id = `item-${Date.now()}`;
        state.selectedItems.push(item);
    });
    
    // Sort selected items hierarchy
    const orderMap = { 'dress': 1, 'top': 2, 'bottom': 3, 'outerwear': 4, 'shoes': 5, 'accessories': 6 };
    state.selectedItems.sort((a, b) => (orderMap[a.category] || 9) - (orderMap[b.category] || 9));
    
    // Set primary item image
    const primaryCategories = ['dress', 'top'];
    const primaryItem = state.selectedItems.find(i => primaryCategories.includes(i.category)) || state.selectedItems[0];
    if (primaryItem) {
        state.clothingImage = primaryItem.imageUrl;
        state.clothingSourceUrl = primaryItem.sourceUrl;
    }
    
    // Sync UI
    if (typeof saveSelectedItems === 'function') saveSelectedItems();
    if (typeof updateUI === 'function') updateUI();
    if (typeof renderClothingHistory === 'function') renderClothingHistory();
    if (typeof renderOutfitSlotsGrid === 'function') {
        const slotsGrid = document.getElementById('outfit-slots-grid');
        if (slotsGrid) slotsGrid.classList.remove('hidden');
        renderOutfitSlotsGrid();
    }
    
    // Close wardrobe modal & optionally expand mix-match section if collapsed
    const modal = document.getElementById('wardrobe-modal');
    if (modal) modal.classList.remove('active');
    
    const settingsPanel = document.getElementById('settings-panel');
    if (settingsPanel && settingsPanel.classList.contains('hidden')) {
        settingsPanel.classList.remove('hidden');
    }
    
    if (typeof closeWardrobe === 'function') {
        closeWardrobe();
    }
    
    if (typeof showToast === 'function') {
        showToast(t('style_suggestion_applied') || 'Đã tạo gợi ý phối đồ!', 'success');
    }
}
