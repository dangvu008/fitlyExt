/**
 * File: prompt_engine/IdentityVerifier.ts
 * Purpose: Post-generation identity verification — checks if AI preserved person's face
 * Layer: Application (Quality Gate)
 * Domain: Try-On → [Pipeline post-processing]
 *
 * Data Contract:
 * - Input:  original person image URL + generated result image URL
 * - Output: IdentityVerifyResult { match: boolean, verdict: string }
 *
 * Flow: Send both images to text-only AI model → parse MATCH/MISMATCH verdict
 * Ported from: fitly-source/supabase/functions/virtual-try-on/index.ts (lines 304-366)
 */

export interface IdentityVerifyResult {
    match: boolean
    verdict: string
    phase: 'initial' | 'refined'
}

const IDENTITY_VERIFY_PROMPT = `Compare IMAGE A (original person) and IMAGE B (try-on result).

CRITICAL GOAL: IMAGE B must be the SAME PERSON as IMAGE A.
If B looks like a different person (for example copied from clothing/model reference), return MISMATCH.

Check strictly:
1) Face identity (eyes, nose, lips, jawline, facial proportions)
2) Skin tone consistency (face/neck/arms/hands)
3) Head-neck-shoulder geometry and natural seam alignment
4) Head-to-body ratio: head size relative to shoulders/torso must stay the same
5) Body proportions: shoulder width, torso length, arm length, hand size, leg length, waist position
6) Pose, camera angle, framing
7) Background structure and perspective
8) If IMAGE A has a hardhat, helmet, hat, glasses, or safety gear, IMAGE B must preserve it naturally

If ANY check fails or is uncertain => MISMATCH.
Answer EXACTLY one word:
- MATCH
- MISMATCH`

export class IdentityVerifier {
    private replicateApiKey: string

    constructor(replicateApiKey: string) {
        this.replicateApiKey = replicateApiKey
    }

    /**
     * Verify identity match between original person and try-on result.
     * Uses text-only Gemini model via Replicate — cheap API call (no image generation).
     */
    async verify(
        originalPersonUrl: string,
        tryOnResultUrl: string,
        phase: 'initial' | 'refined' = 'initial',
    ): Promise<IdentityVerifyResult> {
        console.log(`[IdentityVerifier] Running identity check (${phase})...`)

        try {
            const response = await fetch('https://api.replicate.com/v1/predictions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.replicateApiKey}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'wait',
                },
                body: JSON.stringify({
                    model: 'google/gemini-2.5-flash',
                    input: {
                        prompt: [
                            IDENTITY_VERIFY_PROMPT,
                            '\nIMAGE A (original person):',
                            '\nIMAGE B (try-on result):',
                        ].join('\n'),
                        image: originalPersonUrl,
                        image_b: tryOnResultUrl,
                    },
                }),
            })

            if (!response.ok) {
                const errorText = await response.text()
                console.error(`[IdentityVerifier] API error (${phase}):`, response.status, errorText)
                // On API error, assume match to avoid blocking the flow
                return { match: true, verdict: 'API_ERROR_ASSUMED_MATCH', phase }
            }

            const data = await response.json()

            // Replicate returns output as string or array
            const rawOutput = Array.isArray(data.output) ? data.output.join('') : (data.output || '')
            const verdict = rawOutput.trim().toUpperCase().replace(/[^A-Z]/g, '')

            console.log(`[IdentityVerifier] Verdict (${phase}):`, verdict || 'EMPTY')

            const isMatch = verdict === 'MATCH'
            return { match: isMatch, verdict: verdict || 'EMPTY', phase }

        } catch (error) {
            console.error(`[IdentityVerifier] Error (${phase}):`, error)
            // On error, assume match to avoid blocking
            return { match: true, verdict: 'ERROR_ASSUMED_MATCH', phase }
        }
    }
}
