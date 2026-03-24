/**
 * File: identity_lock_guard.ts
 * Purpose: Verify and refine try-on outputs when generated body geometry drifts
 *          from the original person.
 */

import {
  OPENROUTER_API_BASE,
  callOpenRouterWithRetry,
  type OpenRouterContentPart,
} from './openrouter_executor.ts'

export interface IdentityLockVerifyResult {
  match: boolean
  verdict: string
}

export interface IdentityLockRefineResult {
  imageUrl: string | null
  model: string | null
  success: boolean
}

const OPENROUTER_VISION_VERIFIER_MODEL = 'google/gemini-2.5-flash'

const IDENTITY_LOCK_VERIFY_PROMPT = `Compare IMAGE A (original person) and IMAGE B (try-on result).

CRITICAL GOAL: IMAGE B must be the SAME PERSON as IMAGE A, with the SAME body geometry.
If IMAGE B looks like a different person OR the body proportions drift, return MISMATCH.

Check strictly:
1) Face identity: eyes, nose, lips, jawline, cheekbone structure, facial proportions
2) Skin tone consistency: face, neck, arms, hands
3) HEAD-TO-BODY PROPORTION LOCK:
   - head size relative to shoulders must stay the same
   - neck thickness/length must stay the same
   - shoulder width and torso width must stay the same
4) BODY GEOMETRY LOCK:
   - torso length, arm length, hand size, leg length, waist position, stance width
   - pose, posture, camera angle, framing
5) ACCESSORY / HEADWEAR LOCK:
   - if IMAGE A has a hardhat, helmet, hat, glasses, or safety gear, IMAGE B must preserve it naturally
6) Background structure and perspective

If ANY check fails or is uncertain => MISMATCH.
Answer EXACTLY one word:
- MATCH
- MISMATCH`

const IDENTITY_LOCK_REFINEMENT_PROMPT = `IDENTITY LOCK REFINEMENT (STRICT)

INPUT A: Draft try-on result image (use this ONLY as the outfit / garment source)
INPUT B: Original target person image (ABSOLUTE identity, body geometry, pose, and background source)

TASK:
- Extract ONLY garment details from INPUT A: item type, color, pattern, logo, material, layering.
- Re-apply those garments onto INPUT B.
- Preserve INPUT B exactly for: face, hairline, ears, neck skin, arms, hands, body proportions, pose, camera framing, and background.

NON-NEGOTIABLE BODY GEOMETRY LOCK:
- Head size relative to shoulders and torso MUST remain identical to INPUT B.
- Neck length/thickness, shoulder width, torso length, arm length, hand size, leg length, and waist position MUST remain identical to INPUT B.
- Do NOT slim the body, enlarge the head, narrow the shoulders, shorten the torso, or lengthen the limbs.

ACCESSORY / HEADWEAR LOCK:
- If INPUT B includes a hardhat, helmet, hat, glasses, or safety gear, preserve it exactly and naturally.

STRICT RULES:
- Never copy person identity from INPUT A.
- Never copy body geometry, pose, or background from INPUT A.
- If there is any head/neck seam mismatch, correct it to natural anatomy.
- Keep clothing details photorealistic and faithful to references.

OUTPUT: One corrected photorealistic image where person identity and body geometry are from INPUT B and outfit is preserved from INPUT A.`

export function buildIdentityVerificationContentParts(params: {
  originalPersonImageUrl: string
  candidateResultImageUrl: string
}): OpenRouterContentPart[] {
  return [
    { type: 'text', text: IDENTITY_LOCK_VERIFY_PROMPT },
    { type: 'text', text: 'IMAGE A (original person):' },
    { type: 'image_url', image_url: { url: params.originalPersonImageUrl } },
    { type: 'text', text: 'IMAGE B (try-on result):' },
    { type: 'image_url', image_url: { url: params.candidateResultImageUrl } },
  ]
}

export function buildIdentityRefinementContentParts(params: {
  draftResultImageUrl: string
  originalPersonImageUrl: string
  clothingReferenceImageUrls: string[]
  clothingReferenceLabels?: string[]
}): OpenRouterContentPart[] {
  const parts: OpenRouterContentPart[] = [
    { type: 'text', text: IDENTITY_LOCK_REFINEMENT_PROMPT },
    { type: 'text', text: '=== INPUT A: DRAFT TRY-ON RESULT (extract garments only) ===' },
    { type: 'image_url', image_url: { url: params.draftResultImageUrl } },
    { type: 'text', text: '=== INPUT B: ORIGINAL TARGET PERSON (identity and body geometry source) ===' },
    { type: 'image_url', image_url: { url: params.originalPersonImageUrl } },
  ]

  if (params.clothingReferenceImageUrls.length > 0) {
    parts.push({ type: 'text', text: '=== CLOTHING REFERENCES (preserve these garments accurately) ===' })
    params.clothingReferenceImageUrls.forEach((url, index) => {
      const label = params.clothingReferenceLabels?.[index] || `REFERENCE ITEM ${index + 1}`
      parts.push({ type: 'text', text: label })
      parts.push({ type: 'image_url', image_url: { url } })
    })
  }

  return parts
}

export async function verifyIdentityLock(
  apiKey: string,
  params: {
    originalPersonImageUrl: string
    candidateResultImageUrl: string
  }
): Promise<IdentityLockVerifyResult> {
  try {
    const response = await fetch(`${OPENROUTER_API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://fitly.app',
        'X-Title': 'Fitly Identity Lock Guard',
      },
      body: JSON.stringify({
        model: OPENROUTER_VISION_VERIFIER_MODEL,
        messages: [
          {
            role: 'user',
            content: buildIdentityVerificationContentParts(params),
          },
        ],
      }),
    })

    if (!response.ok) {
      const errorText = await response.text().catch(() => '')
      console.error('[IdentityLockGuard] Verification HTTP error:', response.status, errorText)
      return { match: true, verdict: `VERIFIER_HTTP_${response.status}` }
    }

    const data = await response.json()
    const rawVerdict = String(data.choices?.[0]?.message?.content || '').trim()
    const normalized = rawVerdict.toUpperCase()

    if (normalized.includes('MISMATCH')) {
      return { match: false, verdict: 'MISMATCH' }
    }
    if (normalized.includes('MATCH')) {
      return { match: true, verdict: 'MATCH' }
    }

    return { match: true, verdict: rawVerdict || 'EMPTY_ASSUMED_MATCH' }
  } catch (error) {
    console.error('[IdentityLockGuard] Verification error:', error)
    return { match: true, verdict: 'VERIFIER_ERROR_ASSUMED_MATCH' }
  }
}

export async function refineIdentityLock(
  apiKey: string,
  params: {
    draftResultImageUrl: string
    originalPersonImageUrl: string
    clothingReferenceImageUrls: string[]
    clothingReferenceLabels?: string[]
  }
): Promise<IdentityLockRefineResult> {
  try {
    const result = await callOpenRouterWithRetry(
      apiKey,
      buildIdentityRefinementContentParts(params),
      1,
    )

    return {
      imageUrl: result.imageUrl,
      model: result.model,
      success: true,
    }
  } catch (error) {
    console.error('[IdentityLockGuard] Refinement error:', error)
    return {
      imageUrl: null,
      model: null,
      success: false,
    }
  }
}
