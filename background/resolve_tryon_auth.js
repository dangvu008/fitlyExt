/**
 * File: resolve_tryon_auth.js
 * Purpose: Auth resolution logic for try-on flow — demo mode rescue + token acquisition
 * Layer: Application / Feature (Auth sub-module)
 * Domain: Auth → [try-on flow]
 *
 * Data Contract:
 * - Input:  data object from handleProcessTryOn
 * - Output: { accessToken } OR { demoResponse } OR throws AuthExpiredError
 *
 * Extracted from: process_tryon.js handleProcessTryOn (lines 59-252)
 */

import { supabase } from '../extension/config.js';
import { isDemoMode, getAuthToken, forceRefreshToken, backupSessionForLongOp } from './auth_state_manager.js';
import { DEMO_MODE_OVERRIDE, demoState } from './ENVIRONMENT_CONFIG.js';
import { handleAddUserModel } from './user_model_manager.js';
import { handleSaveRecentClothing } from './recent_clothing_manager.js';
import { isGuestMode } from './auth_handlers.js';
import { log } from './debug_logger.js';

/**
 * Resolve auth state for try-on: determine if demo/guest mode applies,
 * attempt rescue if session looks expired, or acquire a fresh access token.
 *
 * @param {object} data - Original request data from sidebar
 * @returns {{ accessToken: string } | { demoResponse: object }}
 *   - accessToken: valid JWT for Edge Function call
 *   - demoResponse: pre-built response for demo/guest mode (caller should return this directly)
 * @throws {{ errorCode: string, message: string }} when auth is irrecoverable
 */
export async function resolveTryOnAuth(data) {
    log('[TRYON-AUTH] resolveTryOnAuth START');

    // DEBUG: Log Supabase session state
    try {
        const { data: { session } } = await supabase.auth.getSession();
        const ttl = session?.expires_at ? Math.floor((session.expires_at * 1000 - Date.now()) / 1000) : 'N/A';
        log('[TRYON-AUTH] Supabase session:', session ? `exists (TTL: ${ttl}s)` : 'NULL');
    } catch (storageErr) {
        console.error('[TRYON-AUTH] ❌ Cannot check session:', storageErr);
    }

    const guestMode = await isGuestMode();
    let demoMode = await isDemoMode();
    const explicitDemoMode = DEMO_MODE_OVERRIDE || guestMode || !!data.use_mock;
    log('[TRYON-AUTH] guestMode:', guestMode, '| demoMode:', demoMode);

    // CRITICAL FIX: If isDemoMode=true but user previously logged in (has 'user' or stored session)
    // → Do NOT return mock results. Try forceRefreshToken() first.
    if (demoMode && !guestMode && !data.use_mock) {
        const userData = await chrome.storage.local.get(['user', 'fitly-auth-token']);
        const hasUser = !!userData.user;
        const hasStoredSession = !!userData['fitly-auth-token'];

        if (hasUser || hasStoredSession) {
            console.warn('[TRYON-AUTH] ⚠️ isDemoMode=true BUT', hasUser ? 'user exists' : 'stored session found', '→ attempting forceRefreshToken() rescue...');
            try {
                const rescuedToken = await forceRefreshToken(true);
                if (rescuedToken) {
                    log('[TRYON-AUTH] ✅ forceRefreshToken() rescue succeeded — using REAL API');
                    demoMode = false;
                } else {
                    console.warn('[TRYON-AUTH] ⚠️ forceRefreshToken() returned null — falling back to mock');
                }
            } catch (rescueErr) {
                console.error('[TRYON-AUTH] ❌ forceRefreshToken() rescue exception:', rescueErr);
                // Don't throw — gracefully fall back to mock instead of crashing
            }
        }
    }

    // Demo/Guest mode → return mock response immediately
    if (explicitDemoMode) {
        const demoResponse = await _buildDemoResponse(data, guestMode, demoMode);
        return { demoResponse };
    }

    if (demoMode) {
        log('[TRYON-AUTH] demoMode detected without explicit guest/mock — resolving real auth instead of returning demo response');
    }

    // Authenticated mode → resolve access token
    const accessToken = await _resolveAccessToken();
    return { accessToken };
}

/**
 * Build a mock/demo try-on response for guest and demo modes.
 */
async function _buildDemoResponse(data, guestMode, demoMode) {
    await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 1000));

    let currentBalance = demoState.gemsBalance;
    if (guestMode) {
        const storageData = await chrome.storage.local.get('guest_gems_balance');
        currentBalance = storageData.guest_gems_balance ?? demoState.gemsBalance;
    }

    const gemCost = data.quality === 'hd' ? 10 : 5;
    if (currentBalance < gemCost) {
        return { success: false, error: 'Không đủ gems. Đăng nhập để mua thêm gems!' };
    }

    const newBalance = currentBalance - gemCost;
    demoState.gemsBalance = newBalance;

    if (guestMode) {
        await chrome.storage.local.set({ guest_gems_balance: newBalance });
    }

    if (data.person_image && !data.person_image.startsWith('data:')) {
        await handleAddUserModel({ imageUrl: data.person_image, source: 'tryon', label: 'Ảnh thử đồ' });
    }

    await handleSaveRecentClothing({
        imageUrl: data.clothing_image,
        sourceUrl: data.source_url,
        name: data.clothing_name
    });

    const resultUrl = 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800';

    return {
        success: true,
        result_image_url: resultUrl,
        tryon_id: 'tryon-' + Date.now(),
        gems_used: gemCost,
        provider_used: data.use_mock ? 'mock-dev' : (guestMode ? 'guest-demo' : 'demo'),
        gems_remaining: newBalance,
    };
}

/**
 * Resolve a valid access token via forceRefreshToken + fallback chain + JWT validation.
 * @returns {string} valid access token
 * @throws {{ errorCode: string, message: string }}
 */
async function _resolveAccessToken() {
    log('[TRYON-AUTH] Resolving access token via forceRefreshToken...');
    let accessToken;

    try {
        accessToken = await forceRefreshToken();
        log('[TRYON-AUTH] forceRefreshToken result:', accessToken ? 'GOT TOKEN' : 'NULL');
        if (accessToken) await backupSessionForLongOp();
    } catch (forceRefreshErr) {
        console.error('[TRYON-AUTH] ❌ forceRefreshToken threw:', forceRefreshErr.message);
        // Fallback: try getting existing session from Supabase client
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.access_token) {
                let isActuallyValid = false;
                try {
                    const jwtParts = session.access_token.split('.');
                    if (jwtParts.length === 3) {
                        const jwtPayload = JSON.parse(atob(jwtParts[1]));
                        const jwtTtl = (jwtPayload.exp || 0) - Math.floor(Date.now() / 1000);
                        if (jwtTtl > 30) {
                            isActuallyValid = true;
                            log('[TRYON-AUTH] ✅ Fallback: JWT valid, TTL:', jwtTtl, 's');
                        }
                    }
                } catch (_) { /* Can't decode JWT */ }
                if (isActuallyValid) {
                    accessToken = session.access_token;
                }
            }
        } catch (_) { /* exhausted */ }
    }

    if (!accessToken) {
        const authError = new Error('Chưa đăng nhập. Vui lòng đăng nhập để sử dụng AI try-on.');
        authError.errorCode = 'AUTH_REQUIRED';
        throw authError;
    }

    // Validate JWT expiry before proceeding
    _validateJwtExpiry(accessToken);

    return accessToken;
}

/**
 * Validate JWT token is not expired. Throws if expired.
 */
function _validateJwtExpiry(token) {
    try {
        const parts = token.split('.');
        if (parts.length === 3) {
            const payload = JSON.parse(atob(parts[1]));
            const ttlSec = (payload.exp || 0) - Math.floor(Date.now() / 1000);
            log('[TRYON-AUTH] JWT TTL:', ttlSec, 's | expired:', ttlSec <= 0);
            if (ttlSec <= 0) {
                const expiredError = new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
                expiredError.errorCode = 'AUTH_EXPIRED';
                throw expiredError;
            }
        } else {
            const invalidError = new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
            invalidError.errorCode = 'AUTH_EXPIRED';
            throw invalidError;
        }
    } catch (err) {
        if (err.errorCode) throw err;
        console.error('[TRYON-AUTH] ⚠️ JWT decode failed:', err.message);
    }
}
