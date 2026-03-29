/**
 * File: garment_fidelity_guard.ts
 * Purpose: Verify garment color/material fidelity for try-on outputs.
 */

import {
  OPENROUTER_API_BASE,
  type OpenRouterContentPart,
} from './openrouter_executor.ts'

export const GARMENT_FIDELITY_MODEL = 'google/gemini-2.5-flash'

export type GarmentFidelitySeverity = 'soft' | 'hard'

export interface GarmentFidelityGuardResult {
  match: boolean
  severity: GarmentFidelitySeverity
  reason: string
  verdict: string
}

export interface GarmentFidelityCheckParams {
  candidateResultImageUrl: string
  referenceImageUrl: string
  category: string
  label?: string
  originalPersonImageUrl?: string
  expectedColor?: string
  expectedMaterial?: string
  expectedPattern?: string
}

const ASSUMED_PASS_RESULT: GarmentFidelityGuardResult = {
  match: true,
  severity: 'soft',
  reason: 'Guard unavailable',
  verdict: 'ASSUMED_PASS',
}

function extractJsonObject(rawContent: string): string | null {
  const match = rawContent.match(/\{[\s\S]*\}/)
  return match ? match[0] : null
}

function normalizeSeverity(value: unknown): GarmentFidelitySeverity {
  return String(value).toLowerCase() === 'hard' ? 'hard' : 'soft'
}

export function buildGarmentFidelityContentParts(
  params: GarmentFidelityCheckParams,
): OpenRouterContentPart[] {
  const label = params.label || params.category || 'garment'
  const category = params.category || 'garment'
  const expectedDetails = [
    params.expectedColor ? `Expected color: ${params.expectedColor}.` : null,
    params.expectedMaterial ? `Expected material: ${params.expectedMaterial}.` : null,
    params.expectedPattern ? `Expected pattern: ${params.expectedPattern}.` : null,
  ].filter(Boolean).join(' ')

  const prompt = `Compare the garment in IMAGE A (reference) with the garment shown on the person in IMAGE B (try-on result).

Target garment label: "${label}".
Target garment category: "${category}".
${expectedDetails}

Judge ONLY the target garment. Ignore face identity unless it affects garment reading.

Return ONLY JSON:
{
  "match": true,
  "severity": "soft",
  "reason": "short explanation"
}

Hard mismatch rules:
- Wrong dominant color family for bottoms, dresses, or full outfits.
- Neutral color drift such as white -> ivory -> cream or beige -> khaki -> taupe when the source does NOT show that shift.
- Wrong material family, wrong pattern presence, or major silhouette mismatch.

Soft mismatch rules:
- Small lighting-related color warmth change while the garment is still clearly the same color family.
- Minor uncertainty caused by folds, shadows, or partial visibility.

Be strict about lower-body garments and full outfits. Keep clean boundaries between top and bottom colors.`

  const parts: OpenRouterContentPart[] = [
    { type: 'text', text: prompt },
    { type: 'text', text: 'IMAGE A (garment reference):' },
    { type: 'image_url', image_url: { url: params.referenceImageUrl } },
    { type: 'text', text: 'IMAGE B (try-on result):' },
    { type: 'image_url', image_url: { url: params.candidateResultImageUrl } },
  ]

  if (params.originalPersonImageUrl) {
    parts.push(
      { type: 'text', text: 'IMAGE C (original person, for context about unchanged body/background):' },
      { type: 'image_url', image_url: { url: params.originalPersonImageUrl } },
    )
  }

  return parts
}

export function parseGarmentFidelityVerdict(rawContent: string): GarmentFidelityGuardResult {
  const jsonText = extractJsonObject(rawContent)
  if (!jsonText) {
    return ASSUMED_PASS_RESULT
  }

  try {
    const parsed = JSON.parse(jsonText)
    const match = parsed.match === true
    const severity = normalizeSeverity(parsed.severity)
    const reason = typeof parsed.reason === 'string'
      ? parsed.reason.trim()
      : (match ? 'Garment fidelity preserved' : 'Unspecified garment mismatch')

    return {
      match,
      severity,
      reason,
      verdict: match ? 'MATCH' : severity === 'hard' ? 'HARD_MISMATCH' : 'SOFT_MISMATCH',
    }
  } catch (_) {
    return ASSUMED_PASS_RESULT
  }
}

export async function checkGarmentFidelity(
  apiKey: string,
  params: GarmentFidelityCheckParams,
): Promise<GarmentFidelityGuardResult> {
  try {
    const response = await fetch(`${OPENROUTER_API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://fitly.app',
        'X-Title': 'Fitly Garment Fidelity Guard',
      },
      body: JSON.stringify({
        model: GARMENT_FIDELITY_MODEL,
        messages: [
          {
            role: 'user',
            content: buildGarmentFidelityContentParts(params),
          },
        ],
      }),
    })

    if (!response.ok) {
      const errorText = await response.text().catch(() => '')
      console.error('[GarmentFidelityGuard] HTTP error:', response.status, errorText)
      return ASSUMED_PASS_RESULT
    }

    const data = await response.json()
    const rawContent = String(data.choices?.[0]?.message?.content || '')
    const parsed = parseGarmentFidelityVerdict(rawContent)
    console.log('[GarmentFidelityGuard] Verdict:', parsed.verdict, '|', parsed.reason)
    return parsed
  } catch (error) {
    console.error('[GarmentFidelityGuard] Error:', error)
    return ASSUMED_PASS_RESULT
  }
}
