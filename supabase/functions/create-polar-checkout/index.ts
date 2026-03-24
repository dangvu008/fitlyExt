/**
 * File: create-polar-checkout/index.ts
 * Purpose: Tạo URL thanh toán Polar.sh cho người dùng mua Gems
 * Layer: Application
 * 
 * Input: { package_id: string }
 * Output: { url: string } - Checkout URL từ Polar
 * 
 * Flow:
 * 1. Lấy thông tin người dùng từ JWT (Authorization header).
 * 2. Join `gem_packages` để tìm `gateway_price_id` (Product/Price ID) của Polar.
 * 3. Gửi request đến Polar API tạo Checkout Session kèm theo metadata (user_id).
 * 4. Trả về Checkout URL cho Frontend.
 * 
 * Security Note:
 * - Yêu cầu xác thực JWT qua middleware Supabase.
 * - API Key Polar lấy từ môi trường `POLAR_API_KEY`.
 */

// @ts-nocheck — Deno runtime file: deno.land và Deno.env không được VS Code TS server nhận dạng

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

import { createCorsHeaders } from '../lib/security_headers.ts'
import { getDecryptedKey } from '../lib/crypto_vault.ts'

serve(async (req) => {
    const origin = req.headers.get('Origin');
    const corsHeaders = createCorsHeaders(origin);

    // Xử lý CORS cho trình duyệt
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        const supabaseClient = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_ANON_KEY') ?? '',
            {
                global: {
                    headers: { Authorization: req.headers.get('Authorization')! },
                },
            }
        )

        // 1. Xác thực user
        const {
            data: { user },
        } = await supabaseClient.auth.getUser()

        if (!user) {
            return new Response(JSON.stringify({ error: 'Unauthorized' }), {
                status: 401,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        // 1.5 Rate limiting (5 checkouts / minute)
        const supabaseAdmin = createClient(
            Deno.env.get('SUPABASE_URL') ?? '',
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        )

        const { data: minuteLimitRows } = await supabaseAdmin.rpc('check_rate_limit', {
            p_user_id: user.id, p_action: 'create_checkout', p_limit: 5, p_window_seconds: 60
        })
        const minuteLimit = Array.isArray(minuteLimitRows) ? minuteLimitRows[0] : minuteLimitRows

        if (minuteLimit && minuteLimit.allowed === false) {
            const retryAfter = minuteLimit.retry_after_seconds || 10
            console.warn(`[create-polar-checkout] ⚠️ Rate limited: user=${user.id}, retry_after=${retryAfter}s`)
            return new Response(JSON.stringify({
                error: 'RATE_LIMITED',
                message: `Bạn tạo giao dịch quá nhanh. Vui lòng chờ ${retryAfter} giây.`,
                retry_after: retryAfter,
            }), {
                status: 429,
                headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) }
            })
        }

        const { package_id } = await req.json()

        if (!package_id) {
            return new Response(JSON.stringify({ error: 'Missing package_id' }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        // 2. Tìm ID biến thể trong database
        // Reuse supabaseAdmin (đã khởi tạo ở trên cho rate limiting)

        const { data: gemPackage, error: pkgError } = await supabaseAdmin
            .from('gem_packages')
            .select('*')
            .eq('id', package_id)
            .single()

        if (pkgError || !gemPackage) {
            console.error('Package fetch error:', pkgError);
            return new Response(JSON.stringify({ error: 'Invalid package' }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        const priceId = gemPackage.gateway_price_id;

        if (!priceId) {
            return new Response(JSON.stringify({ error: 'Package not configured for payment gateway' }), {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        // 3. Get Polar API key: DB encrypted (AES-256-GCM) → env fallback
        let apiKey: string | null = null
        try {
            apiKey = await getDecryptedKey('polar')
        } catch (err) {
            console.warn('[create-polar-checkout] DB key read failed, trying env fallback:', err)
        }
        if (!apiKey) {
            apiKey = Deno.env.get('POLAR_API_KEY') || null
        }
        const polarUrl = Deno.env.get('POLAR_API_URL') || 'https://api.polar.sh/v1/checkouts/custom/'

        if (!apiKey) {
            return new Response(JSON.stringify({ error: 'Payment gateway missing configuration' }), {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        // Tạo custom checkout session trên Polar
        const polarResponse = await fetch(polarUrl, {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                product_price_id: priceId,
                success_url: "http://localhost:3000/profile?payment=success",
                metadata: {
                    user_id: user.id
                }
            })
        });

        if (!polarResponse.ok) {
            const errorText = await polarResponse.text();
            console.error('Polar error:', errorText);
            return new Response(JSON.stringify({ error: 'Failed to create checkout session' }), {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            })
        }

        const polarData = await polarResponse.json();
        const checkoutUrl = polarData.url;

        // 4. Trả về URLs cho Frontend
        return new Response(JSON.stringify({ url: checkoutUrl }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })

    } catch (error: unknown) {
        const err = error as Error
        console.error('Internal server error:', err.message)
        return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
    }
})
