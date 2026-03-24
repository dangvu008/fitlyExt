/**
 * File: call_edge_with_retry.js
 * Purpose: Call Supabase Edge Function for try-on with timeout + 401 auto-retry
 * Layer: Application / Infrastructure
 * Domain: API → [try-on flow]
 *
 * Data Contract:
 * - Input:  { modelImage, clothingImages, quality, accessToken, tryOnMode }
 * - Output: parsed JSON result from Edge Function
 * - Throws: typed error { errorCode, message, retry_after? }
 *
 * Extracted from: process_tryon.js handleProcessTryOn (lines 296-412)
 */

import { forceRefreshToken } from './auth_state_manager.js';
import { SUPABASE_AUTH_KEY, SUPABASE_AUTH_URL as SUPABASE_URL } from './ENVIRONMENT_CONFIG.js';
import { log } from './debug_logger.js';

const EDGE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Call the process-tryon Edge Function with automatic 401/403 retry.
 *
 * @param {object} params
 * @param {string} params.modelImage - Base64 or URL of model image
 * @param {Array}  params.clothingImages - Array of clothing image objects
 * @param {string} params.quality - 'standard' or 'hd'
 * @param {string} params.accessToken - JWT access token
 * @param {string} [params.tryOnMode] - 'copy_outfit' | 'style_items'
 * @param {boolean} [params.bypassCache] - Skip server-side result cache and force a fresh AI run
 * @param {string} [params.providerPreference] - 'replicate' | 'openrouter' | 'auto'
 * @returns {object} Parsed JSON result from Edge Function
 * @throws {{ errorCode: string, message: string, retry_after?: number }}
 */
export async function callEdgeWithRetry({ modelImage, clothingImages, quality, accessToken, tryOnMode, providerPreference = 'auto', bypassCache = false }) {
    log('[EDGE] Calling Edge Function...');
    const edgeCallStart = Date.now();

    // First attempt
    let response;
    try {
        response = await _callTryOnEdge(accessToken, { modelImage, clothingImages, quality, tryOnMode, providerPreference, bypassCache });
    } catch (fetchErr) {
        if (fetchErr.name === 'AbortError') {
            const timeoutErr = new Error('Xử lý ảnh quá lâu (timeout). Vui lòng thử lại.');
            timeoutErr.errorCode = 'TIMEOUT';
            throw timeoutErr;
        }
        throw fetchErr;
    }

    const edgeCallTime = Date.now() - edgeCallStart;
    log('[EDGE] Edge Function responded in', edgeCallTime, 'ms | status:', response.status);

    // 401/403 → force refresh token and retry once
    if (!response.ok && (response.status === 401 || response.status === 403)) {
        const errBody = await response.clone().json().catch(() => ({}));
        console.error('[EDGE] ❌ Got', response.status, '| body:', JSON.stringify(errBody));
        log('[EDGE] Force refreshing token for retry...');

        let newAccessToken;
        try {
            newAccessToken = await forceRefreshToken(true);
            if (newAccessToken && newAccessToken === accessToken) {
                console.error('[EDGE] ⚠️ Retry token is SAME as original — no actual refresh');
                newAccessToken = null;
            }
        } catch (refreshErr) {
            console.error('[EDGE] ❌ forceRefreshToken threw on retry:', refreshErr.message);
            newAccessToken = null;
        }

        if (!newAccessToken) {
            const authErr = new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
            authErr.errorCode = 'AUTH_EXPIRED';
            throw authErr;
        }

        // Retry with new token
        log('[EDGE] Token refreshed, retrying call...');
        try {
            response = await _callTryOnEdge(newAccessToken, { modelImage, clothingImages, quality, tryOnMode, providerPreference, bypassCache });
        } catch (retryFetchErr) {
            if (retryFetchErr.name === 'AbortError') {
                const retryTimeoutErr = new Error('Xử lý ảnh quá lâu (timeout). Vui lòng thử lại.');
                retryTimeoutErr.errorCode = 'TIMEOUT';
                throw retryTimeoutErr;
            }
            throw retryFetchErr;
        }
        log('[EDGE] Retry call status:', response.status);

        // Retry also got auth error
        if (!response.ok && (response.status === 401 || response.status === 403)) {
            const retryAuthErr = new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
            retryAuthErr.errorCode = 'AUTH_EXPIRED';
            throw retryAuthErr;
        }
    }

    // Non-auth errors
    if (!response.ok) {
        const errorResult = await response.json().catch(() => ({}));
        const apiErr = new Error(errorResult.message || errorResult.error || `Lỗi AI try-on (${response.status})`);
        apiErr.errorCode = errorResult.error || `HTTP_${response.status}`;
        apiErr.retry_after = errorResult.retry_after || null;
        throw apiErr;
    }

    return await response.json();
}

/**
 * Execute a single Edge Function call with timeout.
 */
function _callTryOnEdge(token, { modelImage, clothingImages, quality, tryOnMode, providerPreference, bypassCache }) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), EDGE_TIMEOUT_MS);

    return fetch(`${SUPABASE_URL}/functions/v1/process-tryon`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
            'Authorization': `Bearer ${SUPABASE_AUTH_KEY}`,
            'X-User-Token': token,
            'apikey': SUPABASE_AUTH_KEY,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            model_image: modelImage,
            clothing_images: clothingImages,
            quality: quality || 'standard',
            bypass_cache: !!bypassCache,
            provider_preference: providerPreference || 'auto',
            tryon_mode: tryOnMode || undefined,
        }),
    }).finally(() => clearTimeout(timeoutId));
}
