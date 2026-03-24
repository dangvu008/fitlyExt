/**
 * File: prompt_engine/MultiItemAnalyzer.ts
 * Purpose: TẦNG 0 variant — Gemini Vision phân tích N item images + 1 person image
 * Layer: Application
 * Domain: Multi-Item Mix & Match
 *
 * Data Contract:
 * - Input:  N item image URLs + 1 person image URL
 * - Output: MultiItemAnalysis JSON (per-item data + outfit plan + conflicts)
 *
 * Flow: Upload images → Gemini Vision (text-only) → Parse JSON → Validate
 * Cost: 1 Gemini API call (text generation with image input)
 */

import type { MultiItemAnalysis, ItemAnalysis } from './types.ts'

// =============================================
// MULTI-ITEM ANALYZER PROMPT
// =============================================

const MULTI_ITEM_ANALYZER_PROMPT = `You are a fashion outfit analysis expert. You will receive:
- PERSON_IMAGE (Image 1): A person's photo
- ITEM_IMAGES (Image 2 to Image N): Multiple clothing/accessory product images, each containing ONE item

For EACH item image, identify the clothing or accessory it contains.
Then analyze how all items would work together as an outfit on this person.

Return ONLY valid JSON matching this schema exactly:

{
  "person": {
    "photoType": "< full_body_standing | full_body_natural_pose | upper_body_only | face_only | mirror_selfie | group_photo | sitting >",
    "currentClothing": {
      "top": "< description or null >",
      "bottom": "< description or null >",
      "shoes": "< description or null >",
      "outerwear": "< description or null >"
    },
    "bodyVisibleParts": ["head", "upper_body", "lower_body", "feet"],
    "photoIssues": ["< none | mirror_flip | heavy_filter | low_resolution | holding_objects | multiple_people >"]
  },
  "items": [
    {
      "imageIndex": 1,
      "category": "< top | bottom | dress | jumpsuit | outerwear | shoes | hat | eyewear | bag | belt | scarf | jewelry | watch >",
      "subType": "< e.g. button_down_shirt | skinny_jeans | sneakers | bucket_hat >",
      "layerLevel": 1,
      "colorPrimary": "< color name >",
      "pattern": "< solid | striped | plaid | floral | graphic_print | polka_dot | animal_print | tie_dye | ombre | colorblock | other >",
      "materialAppearance": "< cotton | denim | silk | leather | knit | chiffon | linen | wool | velvet | other >",
      "keyDetails": "< e.g. v-neck, puff_sleeves, high_waist >",
      "sourceLighting": "< studio_cool | studio_warm | natural_outdoor | flash | mixed | low_light | unknown >",
      "extractionDifficulty": "< easy | moderate | hard >"
    }
  ],
  "outfitPlan": {
    "conflicts": [
      {
        "itemA": 1,
        "itemB": 2,
        "conflictType": "< same_slot | incompatible_style | physical_impossible >",
        "description": "< explain the conflict >",
        "resolution": "< ask_user | auto_layer | auto_pick_first | auto_pick_primary >"
      }
    ],
    "layerOrder": [
      { "imageIndex": 1, "layer": "base_top", "level": 1 }
    ],
    "interactions": [
      {
        "between": [1, 2],
        "rule": "< how these items interact physically >",
        "styling": "< styling hint e.g. front_tuck, slight_stack >"
      }
    ],
    "itemsToKeep": [],
    "itemsToReplace": [],
    "recommendedPasses": 2,
    "passPlan": [
      { "pass": 1, "items": [1, 2], "description": "Base: shirt + jeans" }
    ],
    "lightingReference": "person_photo",
    "overallFeasibility": "< high | medium | low >",
    "warnings": []
  },
  "needsUserInput": false,
  "userQuestions": []
}

LAYER LEVEL REFERENCE:
  0 = underwear/base (camisole, tank_top)
  1 = base top (t-shirt, shirt, blouse, crop_top)
  2 = bottom (pants, jeans, skirt, shorts)
  3 = dress/jumpsuit (replaces both top + bottom)
  4 = mid layer (sweater, vest, hoodie)
  5 = outerwear (blazer, jacket, coat)
  6 = belt
  7 = shoes
  8 = accessories (hat, eyewear, bag, scarf, jewelry, watch)

CONFLICT DETECTION RULES:
  - Two items in same slot (2 tops, 2 bottoms, 2 shoes) → conflict
  - Dress + separate bottom → conflict (dress covers bottom)
  - Dress + separate top → ONLY conflict if top is NOT outerwear-like
  - Two tops CAN layer if one is outerwear-like (blazer over t-shirt)
  - Bag, jewelry, scarf → never conflict with each other

If items have conflicts that cannot be auto-resolved, set needsUserInput=true
and provide clear userQuestions with specific options.`

// =============================================
// MULTI-ITEM ANALYZER
// =============================================

export class MultiItemAnalyzer {
    private apiKey: string

    constructor(apiKey: string) {
        this.apiKey = apiKey
    }

    /**
     * Analyze N item images + 1 person image for multi-item outfit planning.
     */
    async analyze(
        itemImageUrls: string[],
        personImageUrl: string,
    ): Promise<MultiItemAnalysis> {
        console.log(`[MultiItemAnalyzer] Analyzing ${itemImageUrls.length} items + 1 person image`)

        try {
            // Build image parts: person first, then items
            const imageParts = await Promise.all([
                this.urlToImagePart(personImageUrl),
                ...itemImageUrls.map(url => this.urlToImagePart(url)),
            ])

            // Build content with labeled images
            const imageLabels = [
                'Image 1 (PERSON_IMAGE): The person to dress',
                ...itemImageUrls.map((_, i) => `Image ${i + 2} (ITEM ${i + 1}): Product image`),
            ]

            const textPart = `${MULTI_ITEM_ANALYZER_PROMPT}\n\n${imageLabels.join('\n')}\n\nAnalyze these ${itemImageUrls.length + 1} images and return the JSON.`

            const requestBody = {
                contents: [{
                    parts: [
                        ...imageParts,
                        { text: textPart },
                    ],
                }],
                generationConfig: {
                    temperature: 0.1,
                    maxOutputTokens: 4096,
                    responseMimeType: 'application/json',
                },
            }

            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${this.apiKey}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(requestBody),
                },
            )

            if (!response.ok) {
                const errText = await response.text()
                throw new Error(`Gemini API error ${response.status}: ${errText}`)
            }

            const data = await response.json()
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text || ''
            const jsonStr = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
            const analysis: MultiItemAnalysis = JSON.parse(jsonStr)

            // Post-process: ensure imageIndex values are correct
            analysis.items.forEach((item, i) => {
                item.imageIndex = i + 1  // 1-indexed matching item order
            })

            console.log(`[MultiItemAnalyzer] ✅ Analyzed ${analysis.items.length} items, ` +
                `${analysis.outfitPlan.conflicts.length} conflicts, ` +
                `feasibility: ${analysis.outfitPlan.overallFeasibility}`)

            return analysis
        } catch (error) {
            console.error('[MultiItemAnalyzer] ❌ Analysis failed:', error)
            return this.fallbackAnalysis(itemImageUrls.length)
        }
    }

    /**
     * Convert URL to Gemini Vision image part.
     */
    private async urlToImagePart(url: string): Promise<Record<string, unknown>> {
        if (url.startsWith('data:')) {
            const match = url.match(/^data:([^;]+);base64,(.+)$/)
            if (match) {
                return { inlineData: { mimeType: match[1], data: match[2] } }
            }
        }
        // For HTTP URLs, fetch and convert to base64
        const response = await fetch(url)
        const blob = await response.blob()
        const buffer = await blob.arrayBuffer()
        const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)))
        return {
            inlineData: {
                mimeType: blob.type || 'image/jpeg',
                data: base64,
            },
        }
    }

    /**
     * Fallback when Gemini analysis fails — assume items are usable, no conflicts.
     */
    private fallbackAnalysis(itemCount: number): MultiItemAnalysis {
        console.warn('[MultiItemAnalyzer] Using fallback analysis')
        const items: ItemAnalysis[] = Array.from({ length: itemCount }, (_, i) => ({
            imageIndex: i + 1,
            category: 'top' as const,
            subType: 'unknown',
            layerLevel: 1,
            colorPrimary: 'unknown',
            pattern: 'solid' as const,
            materialAppearance: 'cotton',
            keyDetails: '',
            sourceLighting: 'unknown' as const,
            extractionDifficulty: 'moderate' as const,
        }))

        return {
            person: {
                photoType: 'full_body_standing',
                currentClothing: { top: null, bottom: null, shoes: null, outerwear: null },
                bodyVisibleParts: ['head', 'upper_body', 'lower_body', 'feet'],
                photoIssues: ['none'],
            },
            items,
            outfitPlan: {
                conflicts: [],
                layerOrder: items.map((item, i) => ({
                    imageIndex: i + 1,
                    layer: 'item',
                    level: item.layerLevel,
                })),
                interactions: [],
                itemsToKeep: [],
                itemsToReplace: [],
                recommendedPasses: 1,
                passPlan: [{ pass: 1, items: items.map(i => i.imageIndex), description: 'All items' }],
                lightingReference: 'person_photo',
                overallFeasibility: 'medium',
                warnings: ['Gemini analysis failed — using fallback. Results may be less accurate.'],
            },
            needsUserInput: false,
            userQuestions: [],
        }
    }
}
