/**
 * File: crop_screenshot.js
 * Purpose: Crop a full-page screenshot to a specific region using OffscreenCanvas
 * Layer: Background / Utility
 * Domain: Image Processing → [try-on flow]
 *
 * Data Contract:
 * - Input:  { screenshotDataUrl, x, y, width, height, devicePixelRatio }
 * - Output: Promise<string> — cropped image as JPEG data URL
 *
 * Flow:
 * 1. Load full screenshot dataUrl into ImageBitmap (via fetch + createImageBitmap)
 * 2. Create OffscreenCanvas sized to crop region (adjusted for DPR)
 * 3. Draw cropped region onto canvas
 * 4. Export as JPEG blob → convert to data URL
 *
 * Edge Cases:
 * - High DPI (devicePixelRatio > 1): coordinates multiply by DPR
 * - Region extends beyond screenshot bounds: clamp to image dimensions
 * - Very large screenshots (4K+): OffscreenCanvas handles fine in SW
 */

/**
 * Crop a region from a full screenshot data URL.
 *
 * @param {Object} params
 * @param {string} params.screenshotDataUrl - Full page screenshot as data URL
 * @param {number} params.x - Left offset in CSS pixels
 * @param {number} params.y - Top offset in CSS pixels
 * @param {number} params.width - Width in CSS pixels
 * @param {number} params.height - Height in CSS pixels
 * @param {number} params.devicePixelRatio - Screen DPR (default 1)
 * @returns {Promise<string>} Cropped image as JPEG data URL
 */
export async function cropScreenshot({ screenshotDataUrl, x, y, width, height, devicePixelRatio = 1 }) {
    // STEP 1: Convert data URL to ImageBitmap
    const response = await fetch(screenshotDataUrl);
    const blob = await response.blob();
    const imageBitmap = await createImageBitmap(blob);

    // STEP 2: Calculate actual pixel coordinates (adjusted for DPR)
    // chrome.tabs.captureVisibleTab captures at device resolution
    const dpr = devicePixelRatio;
    const sx = Math.round(x * dpr);
    const sy = Math.round(y * dpr);
    let sw = Math.round(width * dpr);
    let sh = Math.round(height * dpr);

    // Clamp to image bounds to prevent out-of-range errors
    if (sx + sw > imageBitmap.width) {
        sw = imageBitmap.width - sx;
    }
    if (sy + sh > imageBitmap.height) {
        sh = imageBitmap.height - sy;
    }

    // Safety: ensure non-zero dimensions
    if (sw <= 0 || sh <= 0) {
        throw new Error('Crop region is outside screenshot bounds');
    }

    // STEP 3: Create OffscreenCanvas and draw cropped region
    const canvas = new OffscreenCanvas(sw, sh);
    const ctx = canvas.getContext('2d');

    // drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh)
    ctx.drawImage(imageBitmap, sx, sy, sw, sh, 0, 0, sw, sh);

    // Release ImageBitmap memory
    imageBitmap.close();

    // STEP 4: Export as JPEG blob and convert to data URL
    const resultBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });

    // Convert blob to data URL
    const arrayBuffer = await resultBlob.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < uint8Array.length; i += chunkSize) {
        binary += String.fromCharCode(...uint8Array.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    return `data:image/jpeg;base64,${base64}`;
}
