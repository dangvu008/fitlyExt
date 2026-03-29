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
3) Age consistency: same age group / developmental stage must stay the same
4) If the original person is a child, IMAGE B must remain the same child and must NOT look older, taller, or more mature
5) Head-neck-shoulder geometry and natural seam alignment
6) Head-to-body ratio: head size relative to shoulders/torso must stay the same
7) Body proportions: shoulder width, torso length, arm length, hand size, leg length, waist position
8) Torso silhouette: chest / bust / pectoral size, projection, contour, spacing, underbust line, ribcage width, waist curve, hip width
9) If IMAGE B borrows the clothing/model reference person's torso silhouette or changes feminine/masculine torso cues => MISMATCH
10) If IMAGE B makes the same person look more athletic, more muscular, leaner, broader-chested, more toned, or more standardized than IMAGE A => MISMATCH
11) If loose/baggy clothing hides the torso, compare shoulder line, clavicle zone, ribcage width, upper-arm spacing, and where fabric tension starts
12) Do NOT assume a fitter torso in IMAGE B just because the styling looks cleaner or more fashionable
13) Pose, camera angle, framing
14) Background structure and perspective
15) If IMAGE A has a hardhat, helmet, hat, glasses, or safety gear, IMAGE B must preserve it naturally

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
