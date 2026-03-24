/**
 * File: outfit_description_extractor.ts
 * Purpose: Extract detailed text description of an outfit from a reference image
 * Layer: Application (AI Analysis)
 * Domain: Try-On → [full outfit transfer, Phase 1]
 *
 * Data Contract:
 * - Input:  Reference outfit image URL (string) + Replicate API key (string)
 * - Output: Detailed text description of all garments (string) or throws Error
 * - Authorized consumer: process-tryon Edge Function (full outfit transfer mode)
 *
 * Strategy:
 * Uses gemini-2.5-flash-preview (text-only model via Replicate) to analyze
 * the reference outfit image and produce a structured garment description.
 * This text description then feeds into Phase 2 image generation, eliminating
 * the need to send the reference person image to the image generation model.
 *
 * Edge Cases:
 * - Model wears multiple layers → describe all from innermost to outermost
 * - Partially visible garments → describe what's visible with notes
 * - Accessories/shoes → include in description
 * - API timeout → 30s max wait, throws on failure
 */

const GEMINI_FLASH_MODEL = 'google/gemini-2.5-flash-preview'

const EXTRACTION_PROMPT = `You are a fashion expert. Analyze this image and describe EVERY garment and accessory the person is wearing.

OUTPUT FORMAT — Write a detailed paragraph for each visible item, from top to bottom:

1. **Headwear** (if any): type, color, material
2. **Top/Upper body**: garment type (t-shirt, blouse, sweater, etc.), color, material/fabric, pattern/print, fit (slim/regular/oversized), neckline type, sleeve length
3. **Outerwear** (if any): type (jacket, coat, blazer, etc.), color, material, length, buttons/zippers, whether open or closed
4. **Bottom**: type (jeans, trousers, skirt, etc.), color, material, fit, length
5. **Dress** (if wearing a dress instead of top+bottom): type, color, material, length, neckline, sleeves
6. **Shoes/Footwear**: type (sneakers, boots, heels, etc.), color, material, heel height if applicable
7. **Accessories**: bags, belts, jewelry, scarves, gloves, watches — type, color, material

RULES:
- Be SPECIFIC about colors (not just "blue" → "navy blue", "powder blue", "cobalt blue")
- Mention visible logos, text, or branding
- Describe textures: matte, glossy, knit, woven, leather, suede, denim, silk, cotton
- Note layering order: what's underneath what
- If a garment is partially hidden by another, note what's visible
- Do NOT describe the person's face, hair, body, or background
- Do NOT mention the person's gender, age, or ethnicity
- Focus ONLY on the clothing and accessories

Write your response as a flowing, detailed outfit description — not a bullet list. Start directly with the description, no preamble.`

/**
 * Extract a detailed text description of the outfit from a reference image.
 * Uses Gemini Flash (text-only) via Replicate API.
 *
 * @param outfitImageUrl  URL of the reference outfit image
 * @param replicateApiKey Replicate API key for authentication
 * @returns Detailed text description of all garments
 * @throws Error if API call fails or returns empty
 */
export async function extractOutfitDescription(
  outfitImageUrl: string,
  replicateApiKey: string,
): Promise<string> {
  console.log('[OutfitExtractor] 🔍 Phase 1: Extracting outfit description from reference image...')

  const response = await fetch(
    `https://api.replicate.com/v1/models/${GEMINI_FLASH_MODEL}/predictions`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${replicateApiKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait=30',
      },
      body: JSON.stringify({
        input: {
          prompt: EXTRACTION_PROMPT,
          image_input: [outfitImageUrl],
        },
      }),
    }
  )

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`[OutfitExtractor] Gemini Flash API error ${response.status}: ${errorText}`)
  }

  const prediction = await response.json()
  let output = prediction.output

  // Poll if not done yet (synchronous wait may not always be enough)
  if (prediction.status !== 'succeeded' && prediction.urls?.get) {
    const maxWait = 30000
    const start = Date.now()
    while (Date.now() - start < maxWait) {
      const res = await fetch(prediction.urls.get, {
        headers: { 'Authorization': `Bearer ${replicateApiKey}` },
      })
      const data = await res.json()
      if (data.status === 'succeeded') {
        output = typeof data.output === 'string' ? data.output : data.output?.[0] || ''
        break
      }
      if (data.status === 'failed' || data.status === 'canceled') {
        throw new Error(`[OutfitExtractor] Prediction ${data.status}: ${data.error}`)
      }
      await new Promise(r => setTimeout(r, 2000))
    }
  }

  // Extract text from output
  const description = typeof output === 'string' ? output.trim() : (output?.[0] || '').trim()

  if (!description || description.length < 20) {
    throw new Error('[OutfitExtractor] Empty or too short outfit description returned')
  }

  console.log(`[OutfitExtractor] 📝 Extracted outfit description (${description.length} chars):`, description.substring(0, 150) + '...')
  return description
}
