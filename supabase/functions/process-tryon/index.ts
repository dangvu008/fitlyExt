/**
 * File: process-tryon/index.ts
 * Purpose: Virtual try-on orchestrator — auth, rate limit, prompt, AI call, persist
 * Layer: Application (Orchestrator)
 * Runtime: Deno (Supabase Edge Functions) — IDE may show errors for Deno-specific APIs
 *
 * Refactored: Replicate API logic → lib/replicate_executor.ts
 *             OpenRouter API logic → lib/openrouter_executor.ts
 *             Input processing → lib/input_processor.ts
 */

// @ts-ignore: Deno runtime import — not resolvable by IDE TypeScript
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
// @ts-ignore: Deno runtime import — not resolvable by IDE TypeScript
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
// Pipeline 4 tầng removed — using direct prompt approach (reference: remix-of-style-try-on)
import { buildIsolatedEditPrompt, buildIsolatedEditPromptWithReference, type EditScope } from '../lib/edit_prompt_builder.ts'
// extractOutfitDescription no longer used — switched to direct 2-image approach
// import { extractOutfitDescription } from '../lib/outfit_description_extractor.ts'

import { createCorsHeaders } from '../lib/security_headers.ts'
import { getDecryptedKey } from '../lib/crypto_vault.ts'

// Extracted shared modules
import {
  createReplicatePrediction,
  pollReplicatePrediction,
  extractResultUrl,
  REPLICATE_MODEL,
  type ReplicateInput,
  type ReplicatePrediction,
} from '../lib/replicate_executor.ts'
import {
  callOpenRouterWithRetry,
  OPENROUTER_MODEL,
  type OpenRouterContentPart,
} from '../lib/openrouter_executor.ts'
import {
  refineIdentityLock,
  verifyIdentityLock,
} from '../lib/identity_lock_guard.ts'
import {
  checkGarmentFidelity,
  type GarmentFidelityGuardResult,
} from '../lib/garment_fidelity_guard.ts'
import {
  sanitizeInput,
  generateCacheKey,
  uploadBase64ToStorage,
  uploadUrlToStorage,
} from '../lib/input_processor.ts'
import {
  inferClothingMetadata,
  mergeClothingMetadata,
  normalizeFitIntent,
  normalizeMetadataText,
  shouldInferClothingMetadata,
} from '../lib/clothing_metadata_inference.ts'

// Prompt builders — direct approach (no Pipeline intermediary)
import type { ClothingItem } from '../lib/legacy_prompt_builder.ts'
import {
  buildCopyOutfitContentParts,
  buildDirectOutfitTransferPrompt,
  buildStyleItemsContentParts,
  buildTryOnPrompt,
  pickPrimaryReferenceItem,
  resolveTryOnMode,
  sortClothingItemsForStyling,
  type TryOnMode,
} from '../lib/legacy_prompt_builder.ts'
import { IdentityVerifier } from '../lib/prompt_engine/IdentityVerifier.ts'
import { IdentityRefiner } from '../lib/prompt_engine/IdentityRefiner.ts'

// Note: OutputGuard removed from main flow — Pipeline handled its own guard logic

// =============================================
// MAIN HANDLER
// =============================================

function buildEditContentParts(
  prompt: string,
  modelImageUrl: string,
  referenceImageUrl: string | null
): OpenRouterContentPart[] {
  const parts: OpenRouterContentPart[] = [
    { type: 'text', text: prompt },
    { type: 'text', text: '=== ORIGINAL IMAGE TO EDIT ===' },
    { type: 'image_url', image_url: { url: modelImageUrl } },
  ]

  if (referenceImageUrl) {
    parts.push(
      { type: 'text', text: '=== IDENTITY REFERENCE IMAGE ===' },
      { type: 'image_url', image_url: { url: referenceImageUrl } },
    )
  }

  return parts
}

function appendWarning(existing: string | null, extra: string): string {
  return existing ? `${existing} ${extra}` : extra
}

function detectDataUrlMime(imageUrl: string): string {
  const match = imageUrl.match(/^data:(image\/[-+\w.]+);base64,/)
  return match?.[1] || 'image/png'
}

async function ensureGuardUsableImageUrl(
  imageUrl: string,
  serviceClient: ReturnType<typeof createClient>,
  userId: string
): Promise<string> {
  if (!imageUrl.startsWith('data:')) {
    return imageUrl
  }

  return uploadBase64ToStorage(
    serviceClient,
    userId,
    imageUrl,
    'temp-inputs',
    detectDataUrlMime(imageUrl),
  )
}

type GuardResultStatus = 'pass' | 'refined' | 'failed'

type TryOnGuardResults = {
  body_lock: GuardResultStatus
  garment_fidelity: GuardResultStatus
}

type ExtendedClothingItem = ClothingItem & {
  pattern?: string
  fit_intent?: 'fitted' | 'regular' | 'relaxed' | 'oversized'
  silhouette_notes?: string
}

function sanitizeClothingItem(item: ExtendedClothingItem): ExtendedClothingItem {
  return {
    ...item,
    name: normalizeMetadataText(item.name),
    sub_category: normalizeMetadataText(item.sub_category),
    color: normalizeMetadataText(item.color),
    material: normalizeMetadataText(item.material),
    pattern: normalizeMetadataText(item.pattern),
    fit_intent: normalizeFitIntent(item.fit_intent),
    silhouette_notes: normalizeMetadataText(item.silhouette_notes),
  }
}

function describeClothingForLogs(item: ExtendedClothingItem, idx: number): string {
  return `[process-tryon] Item[${idx}]: name="${item.name || 'N/A'}" category="${item.category}" sub="${item.sub_category || 'N/A'}" color="${item.color || 'N/A'}" material="${item.material || 'N/A'}" pattern="${item.pattern || 'N/A'}" fit="${item.fit_intent || 'N/A'}" transfer_mode="${item.transfer_mode || 'N/A'}"`
}

async function maybeInferMetadataForItem(
  item: ExtendedClothingItem,
  imageUrl: string,
  openrouterApiKey: string | null,
): Promise<ExtendedClothingItem> {
  const normalizedItem = sanitizeClothingItem(item)

  if (!openrouterApiKey || !shouldInferClothingMetadata(normalizedItem)) {
    return mergeClothingMetadata(normalizedItem, {})
  }

  try {
    const inferred = await inferClothingMetadata(
      openrouterApiKey,
      imageUrl,
      normalizedItem.category || 'unknown',
    )
    console.log('[process-tryon] Inferred clothing metadata:', JSON.stringify({
      category: normalizedItem.category,
      name: normalizedItem.name || normalizedItem.sub_category || 'Item',
      color: inferred.color || null,
      material: inferred.material || null,
      pattern: inferred.pattern || null,
      fit_intent: inferred.fit_intent || null,
      confidence: inferred.confidence,
    }))
    return mergeClothingMetadata(normalizedItem, inferred)
  } catch (error) {
    console.warn('[process-tryon] Metadata inference skipped:', error instanceof Error ? error.message : error)
    return mergeClothingMetadata(normalizedItem, {})
  }
}

function getGarmentFidelityTargets(
  items: ExtendedClothingItem[],
  clothingImageUrls: string[],
  resolvedTryOnMode: TryOnMode,
): Array<{
  category: string
  label: string
  referenceImageUrl: string
  expectedColor?: string
  expectedMaterial?: string
  expectedPattern?: string
}> {
  if (resolvedTryOnMode === 'copy_outfit' && items[0] && clothingImageUrls[0]) {
    const source = items[0]
    return [{
      category: 'full_outfit',
      label: source.name || source.sub_category || 'Outfit reference',
      referenceImageUrl: clothingImageUrls[0],
      expectedColor: source.color,
      expectedMaterial: source.material,
      expectedPattern: source.pattern,
    }]
  }

  return items
    .map((item, index) => ({ item, index }))
    .filter(({ item, index }) => {
      if (!clothingImageUrls[index]) return false
      const category = String(item.category || '').toLowerCase()
      return category === 'bottom' || category === 'dress' || category === 'top'
    })
    .map(({ item, index }) => ({
      category: item.category,
      label: item.name || item.sub_category || `REFERENCE ITEM ${index + 1}`,
      referenceImageUrl: clothingImageUrls[index],
      expectedColor: item.color,
      expectedMaterial: item.material,
      expectedPattern: item.pattern,
    }))
}

serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  const corsHeaders = createCorsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const startTime = Date.now()

  try {
    // 1. Validate JWT
    // FIX: Supabase Auth migrated to ES256 signing, but the API Gateway verifies HS256.
    // Client now sends anon key (HS256) in Authorization (Gateway accepts) and
    // user JWT (ES256) in X-User-Token header. We read from X-User-Token first.
    const xUserToken = req.headers.get('X-User-Token')
    const authHeader = req.headers.get('Authorization')

    // Priority: X-User-Token (new) > Authorization Bearer (legacy/fallback)
    const tokenPart = xUserToken || authHeader?.replace('Bearer ', '') || ''
    const tokenSource = xUserToken ? 'X-User-Token' : 'Authorization'

    if (!tokenPart) {
      return new Response(JSON.stringify({ error: 'Missing authorization - no X-User-Token or Authorization header' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    console.log('[process-tryon] Token source:', tokenSource, '| length:', tokenPart.length)

    // Validate JWT expiry
    try {
      const parts = tokenPart.split('.')
      if (parts.length === 3) {
        const payload = JSON.parse(atob(parts[1]))
        const diffSec = Math.floor(((payload.exp || 0) * 1000 - Date.now()) / 1000)
        console.log('[process-tryon] JWT TTL:', diffSec > 0 ? `${diffSec}s` : `EXPIRED ${Math.abs(diffSec)}s ago`)
      }
    } catch (_) { /* non-critical */ }

    // @ts-ignore: Deno runtime API
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    // @ts-ignore: Deno runtime API
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    // @ts-ignore: Deno runtime API
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    // Get Replicate API key: DB encrypted (AES-256-GCM) → env fallback
    let replicateApiKey: string | null = null
    try {
      replicateApiKey = await getDecryptedKey('replicate')
    } catch (err) {
      console.warn('[process-tryon] DB key read failed, trying env fallback:', err)
    }
    if (!replicateApiKey) {
      // @ts-ignore: Deno runtime API
      replicateApiKey = Deno.env.get('REPLICATE_API_KEY') || null
    }

    // Get OpenRouter API key (primary provider)
    // @ts-ignore: Deno runtime API
    const openrouterApiKey: string | null = Deno.env.get('OPENROUTER_API_KEY') || null

    if (!replicateApiKey && !openrouterApiKey) {
      return new Response(JSON.stringify({ error: 'AI service not configured — no OpenRouter or Replicate key' }), {
        status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Use user token for auth, regardless of which header it came from
    const userAuthHeader = `Bearer ${tokenPart}`
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: userAuthHeader } },
    })
    const serviceClient = createClient(supabaseUrl, serviceRoleKey)

    const { data: { user }, error: authError } = await userClient.auth.getUser(tokenPart)
    if (authError || !user) {
      console.error('[process-tryon] ❌ Auth failed:', authError?.message)
      return new Response(JSON.stringify({ error: 'Unauthorized', detail: authError?.message || 'No user found' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }
    const userId = user.id
    console.log('[process-tryon] ✅ Auth success, userId:', userId)

    // 2. Rate limit
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000).toISOString()
    const { count: requestCount, error: countError } = await userClient
      .from('tryon_history')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gt('created_at', oneMinuteAgo)

    if (!countError && requestCount !== null && requestCount >= 5) {
      return new Response(JSON.stringify({
        error: 'RATE_LIMIT_EXCEEDED',
        message: 'Bạn đã đạt giới hạn 5 lần thử/phút.',
        reset_in: '60s'
      }), { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // 3. Parse request
    const body = await req.json()
    let {
      model_image,
      clothing_images,
      quality = 'standard',
      bypass_cache = false,
      provider_preference = 'auto',
      edit_mode = false,
      edit_prompt,
      edit_request_raw,
      edit_scope = 'auto',
      reference_image,
      tryon_mode,
    } = body
    const client_hints = body.client_hints || {} // Optional: metadata từ extension client
    const shouldBypassCache = bypass_cache === true || bypass_cache === 'true'
    const providerPreference = typeof provider_preference === 'string'
      ? provider_preference.toLowerCase()
      : 'auto'

    if (!['replicate', 'openrouter', 'auto'].includes(providerPreference)) {
      return new Response(JSON.stringify({
        error: 'INVALID_INPUT',
        message: 'provider_preference không hợp lệ',
      }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    if (!edit_mode && tryon_mode && tryon_mode !== 'copy_outfit' && tryon_mode !== 'style_items') {
      return new Response(JSON.stringify({
        error: 'INVALID_INPUT',
        message: 'tryon_mode không hợp lệ',
      }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    if (!model_image) {
      return new Response(JSON.stringify({ error: 'model_image là bắt buộc' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    if (edit_mode) {
      if (!edit_prompt?.trim()) {
        return new Response(JSON.stringify({ error: 'edit_prompt là bắt buộc khi edit_mode=true' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (typeof edit_scope !== 'string' || !['auto', 'general', 'color', 'accessory', 'style', 'scene'].includes(edit_scope)) {
        return new Response(JSON.stringify({
          error: 'INVALID_INPUT',
          message: 'edit_scope không hợp lệ'
        }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }

      // Preset-only: no heavy sanitization needed (presets are hardcoded)
      // Basic length guard as defense-in-depth
      if (edit_prompt.length > 500) {
        return new Response(JSON.stringify({
          error: 'INVALID_INPUT',
          message: 'edit_prompt quá dài'
        }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
      edit_prompt = edit_prompt.trim()
      if (typeof edit_request_raw === 'string') {
        edit_request_raw = edit_request_raw.trim()
      }

    } else {
      if (!clothing_images?.length) {
        return new Response(JSON.stringify({ error: 'clothing_images array là bắt buộc' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      if (clothing_images.length > 4) {
        return new Response(JSON.stringify({ error: 'Tối đa 4 món đồ mỗi lần thử' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Basic metadata sanitization (length limit + trim)
      for (let i = 0; i < clothing_images.length; i++) {
        const item = clothing_images[i];
        for (const key of ['name', 'sub_category', 'color', 'material', 'pattern', 'fit_intent', 'silhouette_notes']) {
          if (item[key]) {
            if (typeof item[key] === 'string' && item[key].length > 100) {
              return new Response(JSON.stringify({
                error: 'INVALID_INPUT',
                message: `Thuộc tính ${key} của đồ số ${i + 1} quá dài (max 100 ký tự)`
              }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
            }
            item[key] = String(item[key]).replace(/["'\\]/g, '').trim();
          }
        }

        clothing_images[i] = sanitizeClothingItem(item as ExtendedClothingItem)
      }
    }

    const resolvedTryOnMode: TryOnMode = edit_mode
      ? 'style_items'
      : resolveTryOnMode(tryon_mode, clothing_images as ClothingItem[])

    if (!edit_mode) {
      console.log('[process-tryon] Mode resolved:', resolvedTryOnMode, '| requested:', tryon_mode || 'auto')
    }

    // 4. Load ai_config
    const { data: aiConfig } = await userClient
      .from('ai_config')
      .select('system_prompt, cost_standard, cost_hd')
      .eq('id', 'default')
      .single()

    const systemPrompt = aiConfig?.system_prompt || ''
    const gemsRequired = edit_mode
      ? (aiConfig?.cost_standard || 1)
      : (quality === 'hd' ? (aiConfig?.cost_hd || 2) : (aiConfig?.cost_standard || 1))

    // 5. Check gems balance
    const { data: profile, error: profileError } = await userClient
      .from('profiles')
      .select('gems_balance')
      .eq('id', userId)
      .single()

    if (profileError || !profile) {
      return new Response(JSON.stringify({ error: 'Không tìm thấy profile' }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    if (profile.gems_balance < gemsRequired) {
      return new Response(JSON.stringify({
        error: 'INSUFFICIENT_GEMS',
        message: `Không đủ gems. Cần ${gemsRequired}, hiện có ${profile.gems_balance}.`,
        gems_balance: profile.gems_balance,
        gems_required: gemsRequired
      }), { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // 6. Check cache
    let cacheKey = ''
    if (!edit_mode && !shouldBypassCache) {
      const clothingDataList = clothing_images.map((c: { image: string }) => c.image)
      cacheKey = await generateCacheKey(model_image, clothingDataList, `${quality}:${resolvedTryOnMode}`)
      const { data: cachedResult } = await userClient
        .from('tryon_history')
        .select('id, result_image_url')
        .eq('cache_key', cacheKey)
        .eq('status', 'completed')
        .not('result_image_url', 'is', null)
        .limit(1)
        .maybeSingle()
      if (cachedResult?.result_image_url) {
        console.log('[process-tryon] Cache hit:', cacheKey)
        return new Response(JSON.stringify({
          tryon_id: cachedResult.id,
          result_image_url: cachedResult.result_image_url,
          gems_remaining: profile.gems_balance,
          gems_used: 0,
          cached: true,
          processing_time_ms: Date.now() - startTime,
          mode_used: resolvedTryOnMode,
        }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
    } else if (!edit_mode) {
      console.log('[process-tryon] Cache bypass requested, forcing fresh AI processing')
    }

    // 6.5 Rate limiting — only block genuine abuse, not normal usage
    // Generous limits: normal user does ~2-5 try-ons per session
    const { data: minuteLimitRows } = await serviceClient.rpc('check_rate_limit', {
      p_user_id: userId, p_action: 'tryon', p_limit: 10, p_window_seconds: 60
    })
    const minuteLimit = Array.isArray(minuteLimitRows) ? minuteLimitRows[0] : minuteLimitRows
    if (minuteLimit && minuteLimit.allowed === false) {
      const retryAfter = minuteLimit.retry_after_seconds || 10
      console.warn(`[process-tryon] ⚠️ Rate limited (per-minute): user=${userId}, retry_after=${retryAfter}s`)
      return new Response(JSON.stringify({
        error: 'RATE_LIMITED',
        message: `Bạn đang thử quá nhiều lần. Chờ ${retryAfter} giây rồi thử lại nhé~ ⏳`,
        retry_after: retryAfter,
      }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) }
      })
    }
    // Hourly limit — generous enough for power users
    const { data: hourLimitRows } = await serviceClient.rpc('check_rate_limit', {
      p_user_id: userId, p_action: 'tryon_hourly', p_limit: 50, p_window_seconds: 3600
    })
    const hourLimit = Array.isArray(hourLimitRows) ? hourLimitRows[0] : hourLimitRows
    if (hourLimit && hourLimit.allowed === false) {
      const retryAfter = hourLimit.retry_after_seconds || 60
      const retryMinutes = Math.ceil(retryAfter / 60)
      console.warn(`[process-tryon] ⚠️ Rate limited (per-hour): user=${userId}, retry_after=${retryAfter}s`)
      return new Response(JSON.stringify({
        error: 'RATE_LIMITED',
        message: `Bạn đã dùng khá nhiều lượt rồi. Chờ ${retryMinutes} phút nhé~ ⏳`,
        retry_after: retryAfter,
      }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) }
      })
    }

    // 7. Deduct gems
    const { data: newBalance, error: deductError } = await userClient.rpc('deduct_gems_atomic', {
      p_user_id: userId, p_amount: gemsRequired, p_tryon_id: null,
    })
    if (deductError) {
      return new Response(JSON.stringify({ error: 'GEM_DEDUCTION_FAILED', message: 'Lỗi trừ gems.' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 8. Prepare images + prompt
    let modelImageUrl: string
    let clothingImageUrls: string[] = []
    let sortedClothing: ExtendedClothingItem[] = []
    let finalPrompt: string
    let warning: string | null = null
    const warningCodes: string[] = []
    const guardResults: TryOnGuardResults = {
      body_lock: 'pass',
      garment_fidelity: 'pass',
    }

    try {
      modelImageUrl = model_image.startsWith('http')
        ? model_image
        : await uploadBase64ToStorage(userClient, userId, model_image, 'temp-inputs', 'image/jpeg')

      if (edit_mode) {
        const editRequestText = typeof edit_request_raw === 'string' && edit_request_raw.length > 0
          ? edit_request_raw
          : edit_prompt.trim()
        const resolvedEditScope = edit_scope as EditScope
        // Choose prompt based on whether reference image is available
        if (reference_image) {
          // Reference image available → use face-locked prompt with 2 images
          finalPrompt = buildIsolatedEditPromptWithReference(editRequestText, resolvedEditScope)
          console.log('[process-tryon] EDIT MODE + FACE REFERENCE - prompt (identity-locked):', editRequestText.substring(0, 100), '| scope:', resolvedEditScope)
        } else {
          // No reference → fallback to standard edit prompt (1 image only)
          finalPrompt = buildIsolatedEditPrompt(editRequestText, resolvedEditScope)
          console.log('[process-tryon] EDIT MODE - prompt (isolated, no reference):', editRequestText.substring(0, 100), '| scope:', resolvedEditScope)
        }
      } else {
        if (resolvedTryOnMode === 'copy_outfit') {
          console.log('[process-tryon] COPY OUTFIT MODE (reference repo sandwich flow)')
          const outfitSource = sanitizeClothingItem(
            pickPrimaryReferenceItem(clothing_images as ExtendedClothingItem[]) as ExtendedClothingItem,
          )
          sortedClothing = [outfitSource]

          if (clothing_images.length > 1) {
            warning = 'copy_outfit mode chỉ dùng item chính làm ảnh tham chiếu outfit.'
            warningCodes.push('COPY_OUTFIT_IGNORED_EXTRA_ITEMS')
            console.warn('[process-tryon] Copy outfit mode ignoring extra items:', clothing_images.length - 1)
          }

          const outfitImageUrl = outfitSource.image.startsWith('http')
            ? outfitSource.image
            : await uploadBase64ToStorage(userClient, userId, outfitSource.image, 'temp-inputs', 'image/jpeg')

          clothingImageUrls = [outfitImageUrl]
          sortedClothing = [
            await maybeInferMetadataForItem(outfitSource, outfitImageUrl, openrouterApiKey),
          ]
          console.log(describeClothingForLogs(sortedClothing[0], 0))
          finalPrompt = buildDirectOutfitTransferPrompt(quality, systemPrompt, sortedClothing[0])
          console.log('[process-tryon] Prompt length (copy_outfit):', finalPrompt.length)
        } else {
          console.log('[process-tryon] STYLE ITEMS MODE (reference repo item flow)')
          sortedClothing = sortClothingItemsForStyling(
            clothing_images.map((item: ExtendedClothingItem, idx: number) => ({
              ...item,
              is_primary: item.is_primary ?? (idx === 0),
            }))
          ) as ExtendedClothingItem[]
          clothingImageUrls = await Promise.all(
            sortedClothing.map(async (item: { image: string }) => {
              return item.image.startsWith('http')
                ? item.image
                : await uploadBase64ToStorage(userClient, userId, item.image, 'temp-inputs', 'image/jpeg')
            })
          )
          sortedClothing = await Promise.all(
            sortedClothing.map((item, idx) =>
              maybeInferMetadataForItem(item, clothingImageUrls[idx], openrouterApiKey)
            )
          )

          finalPrompt = buildTryOnPrompt({
            systemPrompt,
            quality,
            clothingItems: sortedClothing as ExtendedClothingItem[],
          })
          console.log('[process-tryon] Prompt length (style_items):', finalPrompt.length)
          sortedClothing.forEach((item, idx) => {
            console.log(describeClothingForLogs(item, idx))
          })
        }
      }
    } catch (uploadError) {
      await userClient.rpc('refund_gems_atomic', { p_user_id: userId, p_amount: gemsRequired, p_tryon_id: null })
      console.error('[process-tryon] Upload error:', uploadError)
      return new Response(JSON.stringify({ error: 'UPLOAD_FAILED', message: 'Lỗi upload ảnh. Gems đã hoàn lại.' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 10. Call AI provider based on preference
    const modeLabel = edit_mode ? 'EDIT' : 'TRY-ON'
    // Prepare image URLs for AI call
    let referenceImageUrl: string | null = null
    if (edit_mode && reference_image) {
      referenceImageUrl = reference_image.startsWith('http')
        ? reference_image
        : await uploadBase64ToStorage(userClient, userId, reference_image, 'temp-inputs', 'image/jpeg')
      console.log('[process-tryon] EDIT MODE: reference image URL:', referenceImageUrl!.substring(0, 80))
    }
    const allImageUrls = edit_mode
      ? (referenceImageUrl ? [modelImageUrl, referenceImageUrl] : [modelImageUrl])
      : [modelImageUrl, ...clothingImageUrls, modelImageUrl]

    const openRouterContentParts = edit_mode
      ? buildEditContentParts(finalPrompt, modelImageUrl, referenceImageUrl)
      : resolvedTryOnMode === 'copy_outfit'
        ? buildCopyOutfitContentParts({
            bodyImageUrl: modelImageUrl,
            referenceImageUrl: clothingImageUrls[0],
            prompt: finalPrompt,
          })
        : buildStyleItemsContentParts({
            bodyImageUrl: modelImageUrl,
            clothingItems: sortedClothing as ClothingItem[],
            clothingImageUrls,
            prompt: finalPrompt,
          })
    allImageUrls.forEach((url, i) => console.log(`[process-tryon] Image[${i}]: ${url.substring(0, 80)}...`))

    // Result will be either a base64 data URL (OpenRouter) or HTTP URL (Replicate)
    let aiResultImageUrl: string | undefined
    let prediction: ReplicatePrediction | undefined
    let usedProvider: 'openrouter' | 'replicate' = 'replicate'
    let usedModel: string = REPLICATE_MODEL

    const providerOrder = providerPreference === 'openrouter'
      ? ['openrouter', 'replicate']
      : providerPreference === 'auto'
        ? ['openrouter', 'replicate']
        : ['replicate', 'openrouter']

    console.log(`[process-tryon] Provider preference=${providerPreference}, order=${providerOrder.join(' -> ')}`)

    for (const provider of providerOrder) {
      if (aiResultImageUrl) break

      if (provider === 'replicate') {
        if (!replicateApiKey) {
          console.log('[process-tryon] ⚠️ No REPLICATE_API_KEY, skipping Replicate')
          continue
        }

        console.log(`[process-tryon] [${modeLabel}] PROVIDER: Replicate (${REPLICATE_MODEL}) for user ${userId}...`)
        const MAX_RETRIES = 3
        let lastReplicateError: unknown = null

        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
          try {
            if (attempt > 0) {
              const isRateLimit = String(lastReplicateError).includes('429')
              const baseDelay = isRateLimit ? 10000 : 2000 * Math.pow(2, attempt - 1)
              const jitter = Math.random() * 1000
              const delay = baseDelay + jitter
              console.log(`[process-tryon] ♻️ Retry attempt ${attempt}/${MAX_RETRIES} after ${Math.round(delay)}ms`)
              await new Promise(resolve => setTimeout(resolve, delay))
            }
            prediction = await createReplicatePrediction(replicateApiKey, {
              prompt: finalPrompt,
              image_input: allImageUrls,
            })
            if (prediction.status !== 'succeeded') {
              prediction = await pollReplicatePrediction(replicateApiKey, prediction.id, 180000, 3000)
            }
            aiResultImageUrl = extractResultUrl(prediction.output)
            usedProvider = 'replicate'
            usedModel = REPLICATE_MODEL
            console.log(`[process-tryon] ✅ Replicate succeeded: id=${prediction.id}`)
            lastReplicateError = null
            break
          } catch (replicateError) {
            lastReplicateError = replicateError
            console.error(`[process-tryon] ❌ Replicate error (attempt ${attempt + 1}/${MAX_RETRIES + 1}):`, replicateError)
            if (String(replicateError).includes('422')) break
          }
        }

        if (lastReplicateError && !aiResultImageUrl) {
          console.error('[process-tryon] Replicate failed, trying next provider if available:', String(lastReplicateError))
        }
        continue
      }

      if (!openrouterApiKey) {
        console.log('[process-tryon] ⚠️ No OPENROUTER_API_KEY, skipping OpenRouter')
        continue
      }

      console.log(`[process-tryon] [${modeLabel}] PROVIDER: OpenRouter (${OPENROUTER_MODEL}) for user ${userId}...`)
      try {
        const openRouterResult = await callOpenRouterWithRetry(
          openrouterApiKey,
          openRouterContentParts,
          2,
        )
        aiResultImageUrl = openRouterResult.imageUrl
        usedProvider = 'openrouter'
        usedModel = openRouterResult.model || OPENROUTER_MODEL
        console.log('[process-tryon] ✅ OpenRouter succeeded')
      } catch (openrouterError) {
        console.error('[process-tryon] OpenRouter failed, trying next provider if available:', openrouterError)
      }
    }

    // ── ALL PROVIDERS FAILED ──
    if (!aiResultImageUrl) {
      await serviceClient.rpc('refund_gems_atomic', { p_user_id: userId, p_amount: gemsRequired, p_tryon_id: null })
      console.error('[process-tryon] 🔴 All AI providers failed.')
      return new Response(JSON.stringify({
        error: 'AI_PROCESSING_FAILED',
        message: 'AI gặp sự cố tạm thời. Gems đã được hoàn lại, thử lại sau nha~ ✨',
      }), {
        status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    if (!edit_mode) {
      const clothingReferenceLabels = sortedClothing.map((item, index) =>
        item.name || item.sub_category || `REFERENCE ITEM ${index + 1}`
      )
      const fidelityTargets = getGarmentFidelityTargets(sortedClothing, clothingImageUrls, resolvedTryOnMode)
      let refinementAttempted = false
      const replicateVerifier = replicateApiKey ? new IdentityVerifier(replicateApiKey) : null
      const replicateRefiner = replicateApiKey ? new IdentityRefiner(replicateApiKey, REPLICATE_MODEL) : null

      const verifyBodyLock = async (phase: 'initial' | 'refined') => {
        const candidateUrl = await ensureGuardUsableImageUrl(aiResultImageUrl, serviceClient, userId)

        if (openrouterApiKey) {
          const verifyResult = await verifyIdentityLock(openrouterApiKey, {
            originalPersonImageUrl: modelImageUrl,
            candidateResultImageUrl: candidateUrl,
          })
          console.log('[process-tryon] Identity lock verification (openrouter):', verifyResult.verdict)
          return verifyResult
        }

        if (replicateVerifier) {
          const verifyResult = await replicateVerifier.verify(modelImageUrl, candidateUrl, phase)
          console.log('[process-tryon] Identity lock verification (replicate):', verifyResult.verdict)
          return verifyResult
        }

        return { match: true, verdict: 'NO_VERIFIER_AVAILABLE' }
      }

      const applySingleRefinement = async (reasonCode: 'BODY_LOCK_REFINED' | 'GARMENT_FIDELITY_REFINED') => {
        if (refinementAttempted) {
          return false
        }

        refinementAttempted = true
        console.log('[process-tryon] Starting single refinement pass. reason=', reasonCode)
        const draftResultUrl = await ensureGuardUsableImageUrl(aiResultImageUrl, serviceClient, userId)

        if (openrouterApiKey) {
          const refineResult = await refineIdentityLock(openrouterApiKey, {
            draftResultImageUrl: draftResultUrl,
            originalPersonImageUrl: modelImageUrl,
            clothingReferenceImageUrls: clothingImageUrls,
            clothingReferenceLabels,
          })

          if (refineResult.success && refineResult.imageUrl) {
            aiResultImageUrl = refineResult.imageUrl
            usedProvider = 'openrouter'
            usedModel = refineResult.model || usedModel
            warningCodes.push(reasonCode)
            return true
          }
        } else if (replicateRefiner) {
          const refineResult = await replicateRefiner.refine(
            draftResultUrl,
            modelImageUrl,
            clothingImageUrls,
            resolvedTryOnMode === 'copy_outfit',
          )

          if (refineResult.success && refineResult.refinedImageUrl) {
            aiResultImageUrl = refineResult.refinedImageUrl
            usedProvider = 'replicate'
            usedModel = REPLICATE_MODEL
            warningCodes.push(reasonCode)
            return true
          }
        }

        return false
      }

      let bodyCheck = await verifyBodyLock('initial')
      if (!bodyCheck.match) {
        const refined = await applySingleRefinement('BODY_LOCK_REFINED')
        if (refined) {
          guardResults.body_lock = 'refined'
          warning = appendWarning(
            warning,
            'Identity-lock refinement applied to restore original torso and body proportions.'
          )
          bodyCheck = await verifyBodyLock('refined')
        }
      }

      if (!bodyCheck.match) {
        guardResults.body_lock = 'failed'
        await serviceClient.rpc('refund_gems_atomic', { p_user_id: userId, p_amount: gemsRequired, p_tryon_id: null })
        return new Response(JSON.stringify({
          error: 'BODY_SILHOUETTE_DRIFT',
          message: 'Kết quả đã làm thay đổi form thân trên/torso so với ảnh gốc. Gems đã được hoàn lại.',
          warning_codes: warningCodes,
          guard_results: guardResults,
        }), {
          status: 422,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (openrouterApiKey && fidelityTargets.length > 0) {
        const runGarmentFidelityChecks = async (): Promise<GarmentFidelityGuardResult[]> => {
          const candidateUrl = await ensureGuardUsableImageUrl(aiResultImageUrl, serviceClient, userId)
          return Promise.all(
            fidelityTargets.map(target =>
              checkGarmentFidelity(openrouterApiKey, {
                candidateResultImageUrl: candidateUrl,
                referenceImageUrl: target.referenceImageUrl,
                category: target.category,
                label: target.label,
                originalPersonImageUrl: modelImageUrl,
                expectedColor: target.expectedColor,
                expectedMaterial: target.expectedMaterial,
                expectedPattern: target.expectedPattern,
              })
            )
          )
        }

        let fidelityResults = await runGarmentFidelityChecks()
        let hardMismatch = fidelityResults.find(result => !result.match && result.severity === 'hard') || null

        fidelityResults
          .filter(result => !result.match && result.severity === 'soft')
          .forEach(result => {
            warningCodes.push('GARMENT_FIDELITY_SOFT_MISMATCH')
            warning = appendWarning(warning, `Minor garment fidelity warning: ${result.reason}`)
          })

        if (hardMismatch) {
          const refined = await applySingleRefinement('GARMENT_FIDELITY_REFINED')
          if (refined) {
            guardResults.garment_fidelity = 'refined'
            warning = appendWarning(
              warning,
              'Garment-fidelity refinement applied to restore garment color/material accuracy.'
            )

            bodyCheck = await verifyBodyLock('refined')
            if (!bodyCheck.match) {
              guardResults.body_lock = 'failed'
              await serviceClient.rpc('refund_gems_atomic', { p_user_id: userId, p_amount: gemsRequired, p_tryon_id: null })
              return new Response(JSON.stringify({
                error: 'BODY_SILHOUETTE_DRIFT',
                message: 'Kết quả đã làm thay đổi form thân trên/torso so với ảnh gốc. Gems đã được hoàn lại.',
                warning_codes: warningCodes,
                guard_results: guardResults,
              }), {
                status: 422,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
              })
            }

            fidelityResults = await runGarmentFidelityChecks()
            hardMismatch = fidelityResults.find(result => !result.match && result.severity === 'hard') || null
          }
        }

        if (hardMismatch) {
          guardResults.garment_fidelity = 'failed'
          await serviceClient.rpc('refund_gems_atomic', { p_user_id: userId, p_amount: gemsRequired, p_tryon_id: null })
          return new Response(JSON.stringify({
            error: 'GARMENT_COLOR_MISMATCH',
            message: 'Kết quả không giữ đúng màu quần/váy tham chiếu. Gems đã được hoàn lại.',
            detail: hardMismatch.reason,
            warning_codes: warningCodes,
            guard_results: guardResults,
          }), {
            status: 422,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        }
      }
    }

    // 11. Upload result to Storage
    // OpenRouter returns base64 data URL → upload via uploadBase64ToStorage
    // Replicate returns HTTP URL → upload via uploadUrlToStorage
    let resultImageUrl: string
    try {
      if (aiResultImageUrl.startsWith('data:')) {
        // Base64 data URL (OpenRouter) → upload directly to tryon-results bucket
        const mimeMatch = aiResultImageUrl.match(/^data:(image\/\w+);base64,/)
        const mime = mimeMatch ? mimeMatch[1] : 'image/png'
        const cleanBase64 = aiResultImageUrl.replace(/^data:image\/\w+;base64,/, '')
        const bytes = Uint8Array.from(atob(cleanBase64), c => c.charCodeAt(0))
        const ext = mime.includes('png') ? 'png' : 'jpg'
        const filename = `${crypto.randomUUID()}.${ext}`
        const storagePath = `${userId}/${filename}`
        const { error: uploadErr } = await serviceClient.storage
          .from('tryon-results')
          .upload(storagePath, bytes, { contentType: mime, upsert: false })
        if (uploadErr) throw new Error(`Storage upload failed: ${uploadErr.message}`)
        const { data: { publicUrl } } = serviceClient.storage.from('tryon-results').getPublicUrl(storagePath)
        resultImageUrl = publicUrl
      } else {
        // HTTP URL (Replicate) → download and upload
        resultImageUrl = await uploadUrlToStorage(serviceClient, userId, aiResultImageUrl, 'results')
      }
    } catch (storageError) {
      console.error('[process-tryon] Storage save error:', storageError)
      resultImageUrl = aiResultImageUrl
    }

    // 12. Save history
    const processingTime = Date.now() - startTime
    const { data: tryonRecord } = await serviceClient
      .from('tryon_history')
      .insert({
        user_id: userId,
        model_image_url: modelImageUrl,
        clothing_image_urls: edit_mode ? [] : clothingImageUrls,
        gems_used: gemsRequired,
        quality: edit_mode ? 'edit' : quality,
        status: 'completed',
        result_image_url: resultImageUrl,
        replicate_prediction_id: prediction?.id || null,
        cache_key: cacheKey || null,
        processing_time_ms: processingTime,
        completed_at: new Date().toISOString(),
      })
      .select('id')
      .single()

    console.log(`[process-tryon] Done in ${processingTime}ms, tryon_id: ${tryonRecord?.id}`)
    return new Response(JSON.stringify({
      tryon_id: tryonRecord?.id || crypto.randomUUID(),
      result_image_url: resultImageUrl,
      gems_remaining: typeof newBalance === 'number' ? newBalance : profile.gems_balance - gemsRequired,
      gems_used: gemsRequired,
      cached: false,
      processing_time_ms: processingTime,
      provider: usedProvider,
      model: usedModel,
      prompt_used: finalPrompt || null,
      mode_used: edit_mode ? 'edit' : resolvedTryOnMode,
      warning,
      warning_codes: warningCodes,
      guard_results: guardResults,
    }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

  } catch (error) {
    console.error('[process-tryon] Unexpected error:', error)
    return new Response(JSON.stringify({ error: 'INTERNAL_ERROR', message: 'Lỗi hệ thống.' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
