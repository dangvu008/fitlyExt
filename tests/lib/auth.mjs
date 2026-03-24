/**
 * File: tests/lib/auth.mjs
 * Purpose: Shared authentication helper for E2E try-on tests
 * Layer: Testing Infrastructure
 *
 * Data Contract:
 * - Input: env vars (TEST_USER_JWT | TEST_EMAIL + TEST_PASSWORD)
 * - Output: JWT access token string
 */

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.mjs'

/**
 * Decode JWT payload without verification (for TTL display only)
 */
export function decodeJwtPayload(token) {
    try {
        const parts = token.split('.')
        if (parts.length !== 3) return null
        return JSON.parse(Buffer.from(parts[1], 'base64').toString())
    } catch {
        return null
    }
}

/**
 * Get auth token from environment.
 * Priority: TEST_USER_JWT > TEST_EMAIL + TEST_PASSWORD
 *
 * @param {Function} log - Logger function (emoji, msg)
 * @returns {Promise<string>} JWT access token
 */
export async function getAuthToken(log) {
    // Priority 1: Direct JWT from env
    if (process.env.TEST_USER_JWT) {
        const token = process.env.TEST_USER_JWT
        const payload = decodeJwtPayload(token)
        if (payload) {
            const ttl = (payload.exp || 0) - Math.floor(Date.now() / 1000)
            log('🔑', `Using env JWT (TTL: ${ttl}s, user: ${payload.sub?.substring(0, 8)}...)`)
            if (ttl <= 0) {
                log('⚠️', 'WARNING: JWT is expired! Attempting to continue anyway...')
            }
        }
        return token
    }

    // Priority 2: Email + password login
    const email = process.env.TEST_EMAIL
    const password = process.env.TEST_PASSWORD
    if (email && password) {
        log('🔐', `Signing in with email: ${email}`)
        const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_ANON_KEY,
            },
            body: JSON.stringify({ email, password }),
        })

        if (!response.ok) {
            const errText = await response.text()
            throw new Error(`Auth failed (${response.status}): ${errText}`)
        }

        const data = await response.json()
        const token = data.access_token
        const ttl = (data.expires_at || 0) - Math.floor(Date.now() / 1000)
        log('✅', `Signed in! Token TTL: ${ttl}s, user: ${data.user?.id?.substring(0, 8)}...`)
        return token
    }

    throw new Error(
        'No auth credentials found.\n' +
        'Set either:\n' +
        '  TEST_USER_JWT=eyJhbGci...\n' +
        '  TEST_EMAIL=you@mail.com TEST_PASSWORD=pass123'
    )
}
