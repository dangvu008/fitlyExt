/**
 * File: validator.js
 * Purpose: Centralized validation functions for Fitly Extension
 * Layer: Shared / Utility
 *
 * Data Contract:
 * - Exports: isValidImageUrl, isValidBase64Image, isValidOutfitData,
 *            isValidWardrobeItem, sanitizeString, isValidUUID
 *
 * Usage: Import in managers (outfit_manager, wardrobe_manager, recent_clothing_manager)
 *        to replace scattered inline validation checks.
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_STRING_LENGTH = 500;

/**
 * Validate a URL suitable for cloud storage (http/https, not data:).
 * @param {*} url
 * @returns {boolean}
 */
export function isValidImageUrl(url) {
    if (!url || typeof url !== 'string') return false;
    const trimmed = url.trim();
    return trimmed.startsWith('http://') || trimmed.startsWith('https://');
}

/**
 * Validate a base64-encoded image data URL.
 * @param {*} data
 * @returns {boolean}
 */
export function isValidBase64Image(data) {
    if (!data || typeof data !== 'string') return false;
    return data.startsWith('data:image/');
}

/**
 * Validate an image source — either a valid URL or base64.
 * @param {*} source
 * @returns {boolean}
 */
export function isValidImageSource(source) {
    return isValidImageUrl(source) || isValidBase64Image(source);
}

/**
 * Validate outfit data has minimum required fields for saving.
 * @param {*} outfit
 * @returns {{ valid: boolean, reason?: string }}
 */
export function isValidOutfitData(outfit) {
    if (!outfit || typeof outfit !== 'object') {
        return { valid: false, reason: 'Outfit data is required' };
    }
    if (!outfit.result_image_url && !outfit.result_image) {
        return { valid: false, reason: 'result_image_url or result_image is required' };
    }
    return { valid: true };
}

/**
 * Validate wardrobe item data.
 * @param {*} item
 * @returns {{ valid: boolean, reason?: string }}
 */
export function isValidWardrobeItem(item) {
    if (!item || typeof item !== 'object') {
        return { valid: false, reason: 'Wardrobe item data is required' };
    }
    if (!item.imageUrl && !item.image_url) {
        return { valid: false, reason: 'imageUrl is required' };
    }
    const url = item.imageUrl || item.image_url;
    if (!isValidImageSource(url)) {
        return { valid: false, reason: 'imageUrl must be a valid URL or base64 image' };
    }
    return { valid: true };
}

/**
 * Sanitize a string input — trim whitespace and enforce max length.
 * @param {*} str
 * @param {number} [maxLength=500]
 * @returns {string}
 */
export function sanitizeString(str, maxLength = MAX_STRING_LENGTH) {
    if (!str || typeof str !== 'string') return '';
    return str.trim().slice(0, maxLength);
}

/**
 * Validate UUID format (v4-like).
 * @param {*} id
 * @returns {boolean}
 */
export function isValidUUID(id) {
    if (!id || typeof id !== 'string') return false;
    return UUID_REGEX.test(id.trim());
}
