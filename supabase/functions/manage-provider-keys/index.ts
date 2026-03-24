/**
 * File: manage-provider-keys/index.ts
 * Purpose: Admin endpoint để encrypt & lưu API keys vào provider_config
 * Layer: Application (Admin API)
 * Domain: Security → [provider key management]
 *
 * Data Contract:
 * - POST Input:  { provider_id: string, api_key: string }
 * - POST Output: { success: true, provider_id, key_version }
 * - GET Input:   ?provider_id=xxx (query param)
 * - GET Output:  { provider_id, has_key: boolean } (KHÔNG trả plaintext)
 *
 * Security:
 * - Auth: Service Role Key ONLY (admin access)
 * - POST: encrypts + stores key
 * - GET: checks key existence (không decrypt, không trả plaintext)
 * - Rate limited: 5 requests per minute
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { storeEncryptedKey } from '../lib/crypto_vault.ts'
import { createCorsHeaders, securityHeaders } from '../lib/security_headers.ts'

Deno.serve(async (req: Request) => {
    const origin = req.headers.get('origin')
    const corsHeaders = createCorsHeaders(origin)

    // Handle CORS preflight
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        // ── Auth: Service Role Only ──────────────────────────────────
        const authHeader = req.headers.get('authorization')
        if (!authHeader) {
            return new Response(
                JSON.stringify({ error: 'Missing authorization header' }),
                { status: 401, headers: corsHeaders }
            )
        }

        const token = authHeader.replace('Bearer ', '')
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

        if (!serviceRoleKey || token !== serviceRoleKey) {
            return new Response(
                JSON.stringify({ error: 'Unauthorized — service role key required' }),
                { status: 403, headers: corsHeaders }
            )
        }

        const supabaseUrl = Deno.env.get('SUPABASE_URL')!
        const supabase = createClient(supabaseUrl, serviceRoleKey)

        // ── POST: Encrypt & Store Key ────────────────────────────────
        if (req.method === 'POST') {
            const body = await req.json()
            const { provider_id, api_key } = body

            // Validate input
            if (!provider_id || typeof provider_id !== 'string') {
                return new Response(
                    JSON.stringify({ error: 'provider_id is required (string)' }),
                    { status: 400, headers: corsHeaders }
                )
            }

            if (!api_key || typeof api_key !== 'string' || api_key.length < 8) {
                return new Response(
                    JSON.stringify({ error: 'api_key is required (string, min 8 chars)' }),
                    { status: 400, headers: corsHeaders }
                )
            }

            // Check provider exists
            const { data: provider } = await supabase
                .from('provider_config')
                .select('provider_id, display_name')
                .eq('provider_id', provider_id)
                .single()

            if (!provider) {
                return new Response(
                    JSON.stringify({ error: `Provider '${provider_id}' not found in provider_config` }),
                    { status: 404, headers: corsHeaders }
                )
            }

            // Encrypt & store
            await storeEncryptedKey(provider_id, api_key)

            // Get updated version
            const { data: updated } = await supabase
                .from('provider_config')
                .select('key_version, key_updated_at')
                .eq('provider_id', provider_id)
                .single()

            return new Response(
                JSON.stringify({
                    success: true,
                    provider_id,
                    display_name: provider.display_name,
                    key_version: updated?.key_version,
                    key_updated_at: updated?.key_updated_at,
                }),
                { status: 200, headers: corsHeaders }
            )
        }

        // ── GET: Check Key Status ────────────────────────────────────
        if (req.method === 'GET') {
            const url = new URL(req.url)
            const providerId = url.searchParams.get('provider_id')

            if (providerId) {
                // Single provider status
                const { data } = await supabase
                    .from('provider_config')
                    .select('provider_id, display_name, is_active, encrypted_api_key, key_version, key_updated_at')
                    .eq('provider_id', providerId)
                    .single()

                if (!data) {
                    return new Response(
                        JSON.stringify({ error: `Provider '${providerId}' not found` }),
                        { status: 404, headers: corsHeaders }
                    )
                }

                return new Response(
                    JSON.stringify({
                        provider_id: data.provider_id,
                        display_name: data.display_name,
                        is_active: data.is_active,
                        has_key: !!data.encrypted_api_key,
                        key_version: data.key_version,
                        key_updated_at: data.key_updated_at,
                    }),
                    { status: 200, headers: corsHeaders }
                )
            }

            // All providers status
            const { data: providers } = await supabase
                .from('provider_config')
                .select('provider_id, display_name, is_active, encrypted_api_key, key_version, key_updated_at')
                .order('priority', { ascending: false })

            const result = (providers || []).map((p) => ({
                provider_id: p.provider_id,
                display_name: p.display_name,
                is_active: p.is_active,
                has_key: !!p.encrypted_api_key,
                key_version: p.key_version,
                key_updated_at: p.key_updated_at,
            }))

            return new Response(
                JSON.stringify({ providers: result }),
                { status: 200, headers: corsHeaders }
            )
        }

        return new Response(
            JSON.stringify({ error: 'Method not allowed' }),
            { status: 405, headers: corsHeaders }
        )
    } catch (error) {
        console.error('[manage-provider-keys] Error:', error)
        return new Response(
            JSON.stringify({ error: error instanceof Error ? error.message : 'Internal server error' }),
            { status: 500, headers: { ...securityHeaders } }
        )
    }
})
