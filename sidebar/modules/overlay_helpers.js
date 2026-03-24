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

function showLoading(show, text = null) {
    state.isProcessing = show;
    if (elements.loadingOverlay) elements.loadingOverlay.classList.toggle('hidden', !show);

    if (show) {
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
    if (elements.loadingProgressBar) elements.loadingProgressBar.style.width = `${percent}%`;
    const progressText = document.getElementById('loading-progress-text');
    if (progressText) progressText.textContent = percent > 0 ? `${Math.round(percent)}%` : '...';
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
