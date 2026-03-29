/**
 * File: overlay_helpers.js
 * Purpose: Helper functions cho loading, error, success overlays, toast notifications.
 * Layer: Application (Sidebar UI Utilities)
 *
 * Dependencies: state, elements (global), t() (i18n), window.i18nHelpers
 *
 * Flow: Sidebar gọi showLoading/showToast/showErrorOverlay → update DOM
 */

// ==========================================
// OVERLAY HELPERS
// ==========================================

let loadingMessageInterval = null;
let loadingMessageIndex = 0;
const LOADING_STAGE_ORDER = ['preparing', 'uploading', 'generating', 'finalizing'];
const LOADING_STAGE_CONTENT = {
    preparing: {
        progress: 12,
        note: 'Đang chuẩn bị ảnh và yêu cầu chỉnh đồ.',
    },
    uploading: {
        progress: 32,
        note: 'Đang gom ảnh và gửi dữ liệu sang luồng xử lý.',
    },
    generating: {
        progress: 58,
        note: 'AI đang dựng lại outfit với chi tiết mới.',
    },
    finalizing: {
        progress: 92,
        note: 'Đang kiểm tra kết quả và hoàn tất lưu ảnh.',
    },
};

function showLoading(show, text = null) {
    state.isProcessing = show;
    if (elements.loadingOverlay) elements.loadingOverlay.classList.toggle('hidden', !show);

    if (show) {
        updateProgress(0);
        setLoadingStage('preparing');
        if (text && elements.loadingText) {
            elements.loadingText.textContent = text;
            if (loadingMessageInterval) { clearInterval(loadingMessageInterval); loadingMessageInterval = null; }
        } else {
            loadingMessageIndex = 0;
            updateLoadingMessage();
            loadingMessageInterval = setInterval(() => { loadingMessageIndex++; updateLoadingMessage(); }, 2500);
        }
        const tipElement = document.getElementById('loading-tip');
        if (tipElement) tipElement.textContent = '💡 ' + t('loading_tip');
    } else {
        if (loadingMessageInterval) { clearInterval(loadingMessageInterval); loadingMessageInterval = null; }
        setLoadingStage('preparing', { progress: 0 });
    }
    updateUI();
}

function updateLoadingMessage() {
    if (elements.loadingText) {
        const { getLoadingMessage, LOADING_MESSAGES } = window.i18nHelpers || {};
        if (getLoadingMessage) {
            elements.loadingText.textContent = getLoadingMessage(loadingMessageIndex, state.locale);
        } else {
            const fallback = ['Đang tìm phong cách hoàn hảo... ✨', 'AI stylist đang làm phép... 🪄', 'Sắp xong rồi, đẹp lắm! 💫'];
            elements.loadingText.textContent = fallback[loadingMessageIndex % fallback.length];
        }
    }
}

function updateProgress(percent) {
    const clamped = Math.max(0, Math.min(100, percent));
    if (elements.loadingProgressBar) elements.loadingProgressBar.style.width = `${clamped}%`;
    const progressContainer = document.querySelector('.magic-progress-container');
    if (progressContainer) progressContainer.style.setProperty('--loading-progress', `${clamped}%`);
    const progressText = document.getElementById('loading-progress-text');
    if (progressText) progressText.textContent = clamped > 0 ? `${Math.round(clamped)}%` : '...';
}

function setLoadingStage(stageKey, options = {}) {
    const resolvedStage = LOADING_STAGE_ORDER.includes(stageKey) ? stageKey : 'preparing';
    const stageConfig = LOADING_STAGE_CONTENT[resolvedStage] || LOADING_STAGE_CONTENT.preparing;
    const activeIndex = LOADING_STAGE_ORDER.indexOf(resolvedStage);

    document.querySelectorAll('.loading-stage').forEach((element, index) => {
        element.classList.toggle('is-active', index === activeIndex);
        element.classList.toggle('is-complete', index < activeIndex);
    });

    const stageNote = document.getElementById('loading-stage-note');
    if (stageNote) {
        stageNote.textContent = options.note || stageConfig.note;
    }

    const nextProgress = typeof options.progress === 'number' ? options.progress : stageConfig.progress;
    if (!options.skipProgressUpdate) {
        const current = parseFloat(elements.loadingProgressBar?.style.width || '0');
        updateProgress(Math.max(current, nextProgress));
    }
}

function showErrorOverlay(show, message = null) {
    if (elements.errorOverlay) {
        elements.errorOverlay.classList.toggle('hidden', !show);
        if (show && message && elements.errorMessageText) elements.errorMessageText.textContent = message;
    }
}

function showSuccessOverlay(show, message = null) {
    if (elements.successOverlay) {
        elements.successOverlay.classList.toggle('hidden', !show);
        if (show && message && elements.successMessageText) elements.successMessageText.textContent = message;
    }
}

function showToast(message, type = 'info') {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    const delay = (type === 'warning' || type === 'error') ? 5000 : 3000;
    setTimeout(() => toast.remove(), delay);
}

// Expose ra window
window.showLoading = showLoading;
window.updateProgress = updateProgress;
window.showErrorOverlay = showErrorOverlay;
window.showSuccessOverlay = showSuccessOverlay;
window.showToast = showToast;
window.setLoadingStage = setLoadingStage;
