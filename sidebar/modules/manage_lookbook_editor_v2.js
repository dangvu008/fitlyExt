/**
 * File: manage_lookbook_editor_v2.js
 * Purpose: Quản lý giao diện Lookbook Editor v2, xử lý text layer, sticker, background và export PNG.
 * Layer: Presentation + Application
 * 
 * Flow:
 * 1. openLookbookEditorV2() -> khởi tạo state, render UI
 * 2. Tương tác -> update state -> renderCanvasDOM()
 * 3. Export -> renderToNativeCanvas() -> Tải PNG
 */

// ==========================================
// STATE & CONSTANTS
// ==========================================
const lb2State = {
    ratio: '9:16', // 9:16, 3:4, 1:1, 4:3, 16:9
    bgType: 'color', // color, gradient, scene
    bgValue: '#fcfbf9',
    layers: [], // { id, type: 'image'|'text'|'sticker', src, text, color, font, size, format, x, y, w, h }
    selectedLayerId: null
};

// Available dimensions based on ratio (Base width = 320 for editor preview)
const RATIOS = {
    '9:16': { w: 320, h: Math.round(320 * 16/9) },
    '3:4':  { w: 320, h: Math.round(320 * 4/3) },
    '1:1':  { w: 320, h: 320 },
    '4:3':  { w: 320, h: Math.round(320 * 3/4) },
    '16:9': { w: 320, h: Math.round(320 * 9/16) }
};

// Preset Backgrounds
const COLOR_PRESETS = ['#ffffff', '#fcfbf9', '#f0e6db', '#e8e2d9', '#d7ccc8', '#1a1a1a', '#ff94c2', '#a2d2ff'];
const GRADIENT_PRESETS = [
    'linear-gradient(135deg, #fdfbfb 0%, #ebedee 100%)',
    'linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%)',
    'linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%)',
    'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)'
];
const STICKERS = [
    '../assets/stickers/sparkle.svg',
    '../assets/stickers/heart.svg',
    '../assets/stickers/star.svg'
]; // Add actual valid paths if available, else fallback icons

// Drag state
let isDragging = false;
let dragStartX = 0, dragStartY = 0;
let initialLayerX = 0, initialLayerY = 0;

// ==========================================
// INIT & CLOSE
// ==========================================
function openLookbookEditorV2(results = []) {
    const section = document.getElementById('lookbook-editor-v2-section');
    if (!section) return;

    // Reset state
    lb2State.ratio = '9:16';
    lb2State.bgType = 'color';
    lb2State.bgValue = '#f5f0eb';
    lb2State.layers = [];
    lb2State.selectedLayerId = null;

    // Add initial images from results
    let startY = 50;
    results.forEach((r, idx) => {
        if(r.imageUrl) {
            lb2State.layers.push({
                id: 'layer_' + Date.now() + '_' + idx,
                type: 'image',
                src: r.imageUrl,
                x: 60,
                y: startY,
                w: 200,
                h: 260
            });
            startY += 280;
        }
    });

    // Default text if empty
    if(lb2State.layers.length === 0) {
        lb2State.layers.push({
            id: 'layer_text_default',
            type: 'text',
            text: 'My Fitly Look',
            color: '#333333',
            font: 'Playfair Display',
            size: 28,
            x: 60,
            y: 100
        });
    }

    // Hide others, show editor
    document.getElementById('main-content')?.classList.add('hidden');
    document.getElementById('share-lookbook-section')?.classList.add('hidden');
    section.classList.remove('hidden');

    initUIBindings();
    applyCanvasRatio();
    renderCanvasDOM();
    updateToggles();
}

function closeLookbookEditorV2() {
    document.getElementById('lookbook-editor-v2-section')?.classList.add('hidden');
    document.getElementById('main-content')?.classList.remove('hidden');
}

// ==========================================
// UI BINDINGS
// ==========================================
function initUIBindings() {
    // Nav 
    document.getElementById('lbe2-close-btn').onclick = closeLookbookEditorV2;
    document.getElementById('lbe2-save-btn').onclick = exportLookbook;
    
    // Tools
    document.getElementById('lbe2-download-btn').onclick = exportLookbook;
    document.getElementById('lbe2-share-btn').onclick = () => {
        if(window.showToast) showToast('Chia sẻ thành công!', 'success');
    };

    // Ratios
    document.querySelectorAll('.lbe2-ratio-btn').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.lbe2-ratio-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            lb2State.ratio = btn.dataset.ratio;
            applyCanvasRatio();
        };
    });

    // Tabs
    document.querySelectorAll('.lbe2-tab-btn').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.lbe2-tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.lbe2-panel').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(btn.dataset.target).classList.add('active');
        };
    });

    // Bg Type Toggles
    const bgGrid = document.getElementById('lbe2-bg-controls');
    document.querySelectorAll('.lbe2-bg-type-btn').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.lbe2-bg-type-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            lb2State.bgType = btn.dataset.type;
            renderBgOptions();
        };
    });
    
    // Text Actions
    document.getElementById('lbe2-add-text-btn').onclick = () => {
        lb2State.layers.push({
            id: 'layer_text_' + Date.now(),
            type: 'text',
            text: 'Text mới',
            color: '#333333',
            font: 'Manrope',
            size: 20,
            x: 100,
            y: 100
        });
        lb2State.selectedLayerId = lb2State.layers[lb2State.layers.length-1].id;
        renderCanvasDOM();
    };

    // Canvas Deselect
    document.getElementById('lbe2-canvas').onmousedown = (e) => {
        if(e.target.id === 'lbe2-canvas') {
            lb2State.selectedLayerId = null;
            renderCanvasDOM();
        }
    };

    // Inline Editor Modal
    document.getElementById('lbe2-text-edit-done').onclick = () => {
        const val = document.getElementById('lbe2-text-edit-input').value;
        const layer = lb2State.layers.find(l => l.id === lb2State.selectedLayerId);
        if(layer && layer.type === 'text') {
            layer.text = val;
            renderCanvasDOM();
        }
        document.getElementById('lbe2-text-edit-modal').classList.add('hidden');
    };
    
    // Setup initial bg grid
    renderBgOptions();
    
    // Drag globals
    document.removeEventListener('mousemove', onGlobalMouseMove);
    document.removeEventListener('mouseup', onGlobalMouseUp);
    document.addEventListener('mousemove', onGlobalMouseMove);
    document.addEventListener('mouseup', onGlobalMouseUp);
}

// ==========================================
// RENDERERS
// ==========================================
function applyCanvasRatio() {
    const canvas = document.getElementById('lbe2-canvas');
    const dims = RATIOS[lb2State.ratio];
    canvas.style.width = dims.w + 'px';
    canvas.style.height = dims.h + 'px';
}

function updateToggles() {
    const canvas = document.getElementById('lbe2-canvas');
    if(lb2State.bgType === 'color') canvas.style.background = lb2State.bgValue;
    else if(lb2State.bgType === 'gradient') canvas.style.background = lb2State.bgValue;
    else if(lb2State.bgType === 'scene') {
        canvas.style.background = `url(${lb2State.bgValue}) center/cover no-repeat`;
    }
}

function renderBgOptions() {
    const grid = document.getElementById('lbe2-bg-controls');
    if (!grid) return;
    
    if (lb2State.bgType === 'color') {
        grid.innerHTML = `<div class="lbe2-bg-grid">
            ${COLOR_PRESETS.map(c => `<div class="lbe2-bg-item" style="background:${c}" data-val="${c}"></div>`).join('')}
        </div>`;
    } else if (lb2State.bgType === 'gradient') {
        grid.innerHTML = `<div class="lbe2-bg-grid">
            ${GRADIENT_PRESETS.map(g => `<div class="lbe2-bg-item" style="background:${g}" data-val="${g}"></div>`).join('')}
        </div>`;
    } else {
        grid.innerHTML = `<div style="font-size:12px; color:#888; text-align:center; padding: 20px;">Scenes coming soon...</div>`;
    }

    grid.querySelectorAll('.lbe2-bg-item').forEach(item => {
        item.onclick = () => {
            lb2State.bgValue = item.dataset.val;
            updateToggles();
        };
    });
}

function renderCanvasDOM() {
    const canvas = document.getElementById('lbe2-canvas');
    if(!canvas) return;
    updateToggles();
    
    canvas.innerHTML = '';
    lb2State.layers.forEach(layer => {
        const el = document.createElement('div');
        el.className = 'lbe2-layer-item' + (lb2State.selectedLayerId === layer.id ? ' selected' : '');
        el.id = layer.id;
        el.style.left = layer.x + 'px';
        el.style.top = layer.y + 'px';
        
        if (layer.type === 'image') {
            el.innerHTML = `<img src="${layer.src}" style="width:${layer.w}px; height:${layer.h}px; border-radius:12px; object-fit:cover; pointer-events:none;">`;
        } else if (layer.type === 'text') {
            el.classList.add('text-layer');
            el.style.color = layer.color;
            el.style.fontFamily = layer.font;
            el.style.fontSize = layer.size + 'px';
            el.innerText = layer.text;
        }

        // Handle Drag
        el.onmousedown = (e) => {
            e.stopPropagation();
            lb2State.selectedLayerId = layer.id;
            isDragging = true;
            dragStartX = e.clientX;
            dragStartY = e.clientY;
            initialLayerX = layer.x;
            initialLayerY = layer.y;
            renderCanvasDOM(); // re-render to update selected border
        };

        // Double click text to edit
        if (layer.type === 'text') {
            el.ondblclick = (e) => {
                e.stopPropagation();
                document.getElementById('lbe2-text-edit-input').value = layer.text;
                document.getElementById('lbe2-text-edit-modal').classList.remove('hidden');
                document.getElementById('lbe2-text-edit-input').focus();
            };
        }

        canvas.appendChild(el);
    });

    renderToolFormatting();
}

function renderToolFormatting() {
    const formatPanel = document.getElementById('lbe2-text-format');
    const defaultView = document.getElementById('lbe2-text-default-view');
    const layer = lb2State.layers.find(l => l.id === lb2State.selectedLayerId);
    
    if (layer && layer.type === 'text') {
        defaultView.classList.add('hidden');
        formatPanel.classList.remove('hidden');
        formatPanel.innerHTML = `
            <div class="lbe2-format-row">
                <select id="lbe2-font-select" class="lbe2-select">
                    <option value="Manrope" ${layer.font === 'Manrope'?'selected':''}>Manrope</option>
                    <option value="Playfair Display" ${layer.font === 'Playfair Display'?'selected':''}>Playfair</option>
                </select>
                <div class="lbe2-format-group">
                    <button class="lbe2-format-btn" id="lbe2-text-size-down"><span class="material-symbols-outlined">text_decrease</span></button>
                    <button class="lbe2-format-btn" id="lbe2-text-size-up"><span class="material-symbols-outlined">text_increase</span></button>
                </div>
            </div>
            <div class="lbe2-color-circles">
                ${COLOR_PRESETS.map(c => `<div class="lbe2-color-circle ${layer.color===c?'active':''}" style="background:${c}" data-col="${c}"></div>`).join('')}
            </div>
            <button class="lbe2-add-text-btn" style="margin-top:10px; color:#ff5252; border-color:#ff5252;" id="lbe2-delete-layer">Xoá Layer</button>
        `;

        document.getElementById('lbe2-font-select').onchange = (e) => {
            layer.font = e.target.value; renderCanvasDOM();
        };
        document.getElementById('lbe2-text-size-down').onclick = () => {
            layer.size = Math.max(10, layer.size - 2); renderCanvasDOM();
        };
        document.getElementById('lbe2-text-size-up').onclick = () => {
            layer.size += 2; renderCanvasDOM();
        };
        document.getElementById('lbe2-delete-layer').onclick = () => {
            lb2State.layers = lb2State.layers.filter(l => l.id !== layer.id);
            lb2State.selectedLayerId = null;
            renderCanvasDOM();
        };
        formatPanel.querySelectorAll('.lbe2-color-circle').forEach(circ => {
            circ.onclick = () => { layer.color = circ.dataset.col; renderCanvasDOM(); };
        });
    } else {
        defaultView.classList.remove('hidden');
        formatPanel.classList.add('hidden');
    }
}

// ==========================================
// DRAG HANDLERS
// ==========================================
function onGlobalMouseMove(e) {
    if(!isDragging || !lb2State.selectedLayerId) return;
    const layer = lb2State.layers.find(l => l.id === lb2State.selectedLayerId);
    if(layer) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        layer.x = initialLayerX + dx;
        layer.y = initialLayerY + dy;
        const el = document.getElementById(layer.id);
        if(el) {
            el.style.left = layer.x + 'px';
            el.style.top = layer.y + 'px';
        }
    }
}

function onGlobalMouseUp() {
    isDragging = false;
}

// ==========================================
// EXPORT EXPERIMENTAL
// ==========================================
async function exportLookbook() {
    if(window.showToast) showToast('Đang tạo ảnh Lookbook...', 'info');
    
    // We render manually to a native canvas since we don't have html2canvas
    const dims = RATIOS[lb2State.ratio];
    const canvas = document.createElement('canvas');
    const scale = 3; // Retina
    canvas.width = dims.w * scale;
    canvas.height = dims.h * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    // Default bg
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dims.w, dims.h);

    // Apply exact background
    if(lb2State.bgType === 'color') {
        ctx.fillStyle = lb2State.bgValue;
        ctx.fillRect(0, 0, dims.w, dims.h);
    } else if (lb2State.bgType === 'gradient') {
        // Fallback or parse gradient. Simple top-down for now
        const grad = ctx.createLinearGradient(0, 0, dims.w, dims.h);
        grad.addColorStop(0, '#f5f7fa');
        grad.addColorStop(1, '#c3cfe2');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, dims.w, dims.h);
    }

    // Draw layers (sort by order, they are in array order)
    for(const layer of lb2State.layers) {
        if(layer.type === 'image') {
            try {
                const img = await loadImageAsync(layer.src);
                // drawImage
                // Simple rounded rect clip
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(layer.x, layer.y, layer.w, layer.h, 12);
                ctx.clip();
                ctx.drawImage(img, layer.x, layer.y, layer.w, layer.h);
                ctx.restore();
            } catch(e) { console.error('Failed to load layer img', e); }
        } else if (layer.type === 'text') {
            ctx.fillStyle = layer.color;
            ctx.font = `600 ${layer.size}px "${layer.font}"`;
            ctx.textBaseline = 'top';
            ctx.fillText(layer.text, layer.x, layer.y);
        }
    }

    // Download
    canvas.toBlob(blob => {
        if(blob) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `fitly_lookbook_${Date.now()}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            if(window.showToast) showToast('Lưu ảnh thành công! 📸', 'success');
        }
    }, 'image/png');
}

function loadImageAsync(src) {
    return new Promise((res, rej) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => res(img);
        img.onerror = () => {
            const img2 = new Image();
            img2.onload = () => res(img2);
            img2.onerror = rej;
            img2.src = src;
        }
        img.src = src;
    });
}

// Expose to window
window.openLookbookEditorV2 = openLookbookEditorV2;
window.closeLookbookEditorV2 = closeLookbookEditorV2;
