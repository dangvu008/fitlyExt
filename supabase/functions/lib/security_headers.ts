/**
 * File: lib/security_headers.ts
 * Purpose: Shared security headers cho tất cả Edge Functions
 * Layer: Infrastructure
 */

export const securityHeaders = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Type': 'application/json',
};

/**
 * Creates CORS headers for Edge Functions.
 * Restricts origin to chrome-extension in production if provided.
 */
export function createCorsHeaders(origin?: string | null): Record<string, string> {
    const allowedPattern = /^chrome-extension:\/\//;
    // Only allow chrome-extension:// origins. Non-matching origins get empty string → browser blocks CORS.
    // NOTE: Supabase local dev (curl/Postman) doesn't send Origin header → still works for testing.
    const allowedOrigin = origin && allowedPattern.test(origin) ? origin : '';

    return {
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-user-token',
        ...securityHeaders,
    };
}
