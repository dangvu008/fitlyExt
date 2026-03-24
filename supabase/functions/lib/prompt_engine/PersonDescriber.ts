/**
 * File: prompt_engine/PersonDescriber.ts
 * Purpose: Pass 1 of 2-pass approach — extract detailed text description of the person in IMAGE_B
 * Layer: Application
 * Domain: PromptEngine → [identity anchoring]
 *
 * Data Contract:
 * - Input:  personImageUrl (string), replicateApiKey (string)
 * - Output: PersonDescription (structured text anchor for identity preservation)
 *
 * Flow: Send IMAGE_B to Gemini Vision (text-only, cheap) → get structured description
 * Purpose: Gives the generation pass a strong TEXT-based identity anchor,
 *          reducing visual drift when Gemini processes both person + garment images.
 *
 * Cost: ~0.001$ per call (text-only output, no image generation)
 * Latency: ~2-4 seconds
 */

export interface PersonDescription {
    /** Full text description to inject into generation prompt */
    descriptionText: string
    /** Whether the description was successfully generated (false = fallback used) */
    fromVision: boolean
}

const PERSON_DESCRIBE_PROMPT = `You are an expert at describing people in photos for identity preservation.

Analyze the person in this image and provide a DETAILED description. This description will be used to ensure the person's identity is preserved when editing their clothing.

Return ONLY this exact format (no other text):

FACE: [detailed face description - eye shape/color, nose shape, lip shape, jawline, skin tone, any facial hair, expression, beauty marks, wrinkles]
HAIR: [hair color, length, style, parting, texture]
BODY: [build/frame, approximate height category, visible skin tone]
POSE: [exact pose - arm positions, leg positions, head angle, body facing direction]
BACKGROUND: [detailed background description - setting, objects, colors, lighting direction]
CURRENT_CLOTHING: [what they are currently wearing - describe each visible garment]
ACCESSORIES: [any visible accessories - glasses, watch, jewelry, hat, bag, etc.]
ETHNICITY_CUES: [perceived ethnicity/race - this MUST be preserved exactly in the output]`

export class PersonDescriber {
    private replicateApiKey: string

    constructor(replicateApiKey: string) {
        this.replicateApiKey = replicateApiKey
    }

    /**
     * Describe the person in IMAGE_B using Gemini Vision (text-only, cheap).
     * Returns a structured text description to anchor identity in the generation pass.
     */
    async describe(personImageUrl: string): Promise<PersonDescription> {
        console.log('[PersonDescriber] 🔍 Describing person...')
        const start = Date.now()

        try {
            const response = await fetch(
                'https://api.replicate.com/v1/models/google/gemini-2.5-flash-preview/predictions',
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${this.replicateApiKey}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'wait=30',
                    },
                    body: JSON.stringify({
                        input: {
                            prompt: PERSON_DESCRIBE_PROMPT,
                            image_input: [personImageUrl],
                        },
                    }),
                }
            )

            if (!response.ok) {
                throw new Error(`Replicate API error ${response.status}: ${await response.text()}`)
            }

            const prediction = await response.json()
            let output = prediction.output

            // Poll if not yet complete
            if (prediction.status !== 'succeeded' && prediction.urls?.get) {
                output = await this.pollForResult(prediction.urls.get)
            }

            const descriptionText = typeof output === 'string' ? output : output?.[0] || ''

            if (!descriptionText || descriptionText.length < 50) {
                throw new Error('Description too short or empty')
            }

            console.log(`[PersonDescriber] ✅ Done in ${Date.now() - start}ms (${descriptionText.length} chars)`)
            return { descriptionText, fromVision: true }
        } catch (error) {
            console.error('[PersonDescriber] ❌ Error, using empty description:', error)
            return { descriptionText: '', fromVision: false }
        }
    }

    /**
     * Format the description as a prompt injection block.
     * Only returns content if description was successfully generated.
     */
    static formatAsPromptBlock(description: PersonDescription): string {
        if (!description.fromVision || !description.descriptionText) {
            return ''
        }

        return `
═══════════════════════════════════════════
PERSON IDENTITY ANCHOR (from pre-analysis of IMAGE_B):
═══════════════════════════════════════════
The following description was extracted from IMAGE_B BEFORE any editing.
Your output person MUST match this description EXACTLY. Any deviation = identity failure.

${description.descriptionText}

USE THIS AS YOUR GROUND TRUTH for the person's identity.
If your output conflicts with this description → you have drifted → REDO.
═══════════════════════════════════════════`
    }

    private async pollForResult(url: string): Promise<string> {
        const maxWait = 30000
        const start = Date.now()
        while (Date.now() - start < maxWait) {
            const res = await fetch(url, {
                headers: { 'Authorization': `Bearer ${this.replicateApiKey}` },
            })
            const data = await res.json()
            if (data.status === 'succeeded') {
                return typeof data.output === 'string' ? data.output : data.output?.[0] || ''
            }
            if (data.status === 'failed' || data.status === 'canceled') {
                throw new Error(`PersonDescriber prediction ${data.status}: ${data.error}`)
            }
            await new Promise(r => setTimeout(r, 2000))
        }
        throw new Error('PersonDescriber poll timeout')
    }
}
