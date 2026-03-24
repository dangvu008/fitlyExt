/**
 * File: legacy_prompt_builder.ts
 * Purpose: Reference-repo prompt builders for extension try-on flows.
 * Layer: Application (Prompt Generation)
 *
 * This file intentionally mirrors the prompt structure used in
 * dangvu008/remix-of-style-try-on:
 * - copy outfit => sandwich flow (target -> reference -> target)
 * - choose items => interleaved item labels + images
 */

export type TryOnMode = 'copy_outfit' | 'style_items'

export interface ClothingItem {
  category: string
  name?: string
  image?: string
  image_type?: string
  color?: string
  material?: string
  is_primary?: boolean
  sub_category?: string
  transfer_mode?: 'full_outfit' | 'single_item' | 'overlay'
}

export interface PromptBuilderInput {
  systemPrompt: string
  quality: string
  clothingItems: ClothingItem[]
}

export interface OpenRouterContentPart {
  type: 'text' | 'image_url'
  text?: string
  image_url?: { url: string }
}

const CATEGORY_PRIORITY: Record<string, number> = {
  dress: 0,
  top: 1,
  bottom: 2,
  outerwear: 3,
  shoes: 4,
  accessories: 5,
  accessory: 5,
}

function withQualitySuffix(quality: string): string {
  return quality === 'hd'
    ? 'Ultra HD photorealistic quality. Maximum fabric detail, zero AI artifacts.'
    : 'Photorealistic quality, clean edges, natural appearance.'
}

function normalizeLabel(item: ClothingItem): string {
  return item.name || item.sub_category || item.category || 'Item'
}

function placementHint(item: ClothingItem): string {
  const itemType = normalizeLabel(item).toLowerCase()
  const category = (item.category || '').toLowerCase()

  if (/giay|shoe|sneaker|boot|heel|sandal/i.test(itemType) || category === 'shoes') {
    return 'MUST BE WORN ON THE FEET - not beside or floating'
  }
  if (/ao|shirt|top|jacket|blouse|sweater|hoodie|tee|polo/i.test(itemType) || category === 'top') {
    return 'replace current top clothing'
  }
  if (/quan|pant|short|jean|skirt|trouser/i.test(itemType) || category === 'bottom') {
    return 'replace current bottom clothing'
  }
  if (/vay|dress|gown|jumpsuit/i.test(itemType) || category === 'dress') {
    return 'replace both current top and bottom clothing'
  }
  if (/coat|outerwear|cardigan|blazer/i.test(itemType) || category === 'outerwear') {
    return 'wear as the outer layer over the applied outfit'
  }
  if (/hat|bag|belt|watch|scarf|jewelry|accessor/i.test(itemType) || category === 'accessories' || category === 'accessory') {
    return 'wear properly as an accessory in the correct body position'
  }
  return 'wear on body'
}

export function sortClothingItemsForStyling(items: ClothingItem[]): ClothingItem[] {
  return [...items]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const priorityA = CATEGORY_PRIORITY[a.item.category] ?? 99
      const priorityB = CATEGORY_PRIORITY[b.item.category] ?? 99
      return priorityA === priorityB ? a.index - b.index : priorityA - priorityB
    })
    .map(entry => entry.item)
}

export function resolveTryOnMode(
  requestedMode: string | undefined,
  clothingItems: ClothingItem[]
): TryOnMode {
  if (requestedMode === 'copy_outfit' || requestedMode === 'style_items') {
    return requestedMode
  }

  if (clothingItems.some(item => item.transfer_mode === 'full_outfit')) {
    return 'copy_outfit'
  }

  if (clothingItems.length > 1) {
    return 'style_items'
  }

  // Single-item extension flow now maps to "copy outfit" by requirement.
  return 'copy_outfit'
}

export function pickPrimaryReferenceItem(items: ClothingItem[]): ClothingItem {
  return items.find(item => item.is_primary) || items[0]
}

export function buildDirectOutfitTransferPrompt(quality: string, systemPrompt: string): string {
  const prompt = `OUTFIT TRANSFER - TWO-PHASE PROCESS

=== PHASE 1: STUDY AND MEMORIZE THE TARGET PERSON (HIGHEST PRIORITY) ===
Look at the TARGET PERSON photo below FIRST. Memorize EVERYTHING about them:
- Their EXACT face: every facial feature, expression, skin texture, skin tone
- Their EXACT body shape: height, weight, muscle tone, body fat, proportions. Do NOT idealize or change ANY body dimension
- Their EXACT pose: standing angle, leg position, arm position, shoulder tilt, head tilt, spine curvature
- Their EXACT background, lighting, and environment
- Their EXACT hair: color, length, style, texture

You MUST reproduce this person EXACTLY as they are. They are NOT changing their pose, body, or face. They are ONLY changing clothes.

=== PHASE 2: EXTRACT CLOTHING ONLY FROM MODEL PHOTO ===
From the MODEL PHOTO, extract ONLY the clothing design:
- Garment shapes, colors, patterns, textures, fabric type, material finish
- Pay EXTREME attention to FABRIC MATERIAL: satin vs cotton vs denim vs leather vs polyester vs wool vs silk vs nylon etc.
- If the clothing is smooth/matte fabric, output MUST show smooth/matte fabric. If it's denim, output MUST show denim texture.
- Do NOT substitute or approximate materials. A smooth navy jacket is NOT the same as a denim jacket.
- Do NOT extract the model's body shape, height, muscularity, or pose
- The model photo is PURELY a clothing catalog reference. Ignore their body completely.

=== STRICT RULES ===
1. POSE PRESERVATION (NON-NEGOTIABLE):
   - The output pose MUST be PIXEL-IDENTICAL to the TARGET PERSON's pose
   - NEVER change the standing angle, leg position, arm position, or body orientation
   - If target is leaning left, output MUST lean left. If target has arms crossed, output MUST have arms crossed
   - The camera angle and distance MUST match the TARGET PERSON's photo exactly

2. BODY SHAPE PRESERVATION (NON-NEGOTIABLE):
   - Keep the TARGET PERSON's EXACT body proportions: same waist, same shoulders, same legs, same arms
   - HEAD-TO-BODY ratio must remain identical to the TARGET PERSON
   - Neck length/thickness, torso length, hand size, and stance width must remain identical to the TARGET PERSON
   - Do NOT make them taller, thinner, more muscular, or change ANY body dimension
   - Do NOT blend the model's physique onto the target. The model's body is IRRELEVANT
   - Clothing must drape and fit according to the TARGET PERSON's real body, not the model's

3. FACE PRESERVATION (NON-NEGOTIABLE):
   - The face MUST be 100% identical to the TARGET PERSON
   - Same expression, same skin texture, same complexion, same facial structure
   - If the TARGET PERSON wears a hardhat, helmet, glasses, or safety gear, preserve it exactly

4. CLOTHING APPLICATION:
   - Map the extracted clothing onto the TARGET PERSON's unchanged body
   - Adapt fit naturally to the target's actual proportions
   - Preserve EXACT colors, patterns, and FABRIC MATERIAL/TEXTURE from the model's outfit
   - A smooth polyester jacket MUST remain smooth polyester, NOT become denim or canvas
   - A cotton t-shirt MUST remain cotton, NOT become silk or satin
   - Natural fabric draping matching target's body and pose

5. MATERIAL ACCURACY (NON-NEGOTIABLE):
   - The fabric texture in the output MUST match the source clothing EXACTLY
   - Pay attention to: shininess/matte, weave pattern, thickness, stiffness, drape behavior
   - Common mistakes to AVOID: turning smooth fabric into denim, turning matte into glossy, changing fabric weight

OUTPUT: ONE photorealistic image of the TARGET PERSON in their original pose wearing the model's outfit. The person must be 100% recognizable as themselves.
${withQualitySuffix(quality)}
${systemPrompt?.trim() || ''}`.trim()

  return prompt
}

export function buildTryOnPrompt(input: PromptBuilderInput): string {
  const { systemPrompt, quality } = input
  const clothingItems = sortClothingItemsForStyling(input.clothingItems)
  const clothingNames = clothingItems.map(item => normalizeLabel(item)).join(', ')

  const prompt = `VIRTUAL CLOTHING TRY-ON - STRICT ACCURACY REQUIRED

YOU MUST FOLLOW THESE RULES EXACTLY:

1. IDENTITY PRESERVATION (CRITICAL):
   - Keep the EXACT same face, hair, skin tone, body shape from the original photo
   - Keep the EXACT same pose and background
   - HEAD-TO-BODY ratio must remain identical to the original person
   - Shoulder width, neck length, torso length, arm length, and leg length must remain identical to the original person
   - If the original person wears a hardhat, helmet, glasses, or safety gear, preserve it exactly

2. CLOTHING PLACEMENT (CRITICAL):
   - SHOES must be WORN ON THE FEET of the person, NOT floating or placed beside them
   - TOPS/SHIRTS must replace the current top the person is wearing
   - BOTTOMS/PANTS must replace the current bottom the person is wearing
   - DRESSES must replace both current top and bottom clothing
   - OUTERWEAR must be worn naturally as the top layer
   - ACCESSORIES must be worn properly on the correct body area

3. COLOR & DESIGN ACCURACY (CRITICAL):
   - Each clothing item MUST have the EXACT SAME COLOR as shown in its reference image
   - Each clothing item MUST have the EXACT SAME PATTERN/DESIGN as its reference
   - Do NOT change or blend colors - use the EXACT colors from the clothing reference images

4. FABRIC & MATERIAL ACCURACY (CRITICAL):
   - Each clothing item MUST preserve the EXACT SAME FABRIC MATERIAL/TEXTURE from its reference image
   - Smooth polyester MUST remain smooth polyester, NOT become denim or canvas
   - Denim MUST remain denim, cotton MUST remain cotton, silk MUST remain silk
   - Pay attention to: shininess/matte finish, weave pattern, fabric thickness, stiffness
   - Do NOT substitute or approximate materials - a smooth navy jacket is NOT a denim jacket

5. REALISM:
   - Natural fabric draping and shadows matching the actual material type
   - Proper perspective matching the body pose
   - Seamless integration - should look like a real photo

CLOTHING TO APPLY: ${clothingNames}

OUTPUT: Generate ONE photorealistic image showing the person WEARING all specified items correctly with EXACT fabric materials preserved.
${withQualitySuffix(quality)}
${systemPrompt?.trim() || ''}`.trim()

  return prompt
}

export function buildCopyOutfitContentParts(params: {
  bodyImageUrl: string
  referenceImageUrl: string
  prompt: string
}): OpenRouterContentPart[] {
  const { bodyImageUrl, referenceImageUrl, prompt } = params

  return [
    { type: 'text', text: prompt },
    { type: 'text', text: '=== TARGET PERSON (STUDY THIS PERSON FIRST - memorize their face, body, and pose) ===' },
    { type: 'image_url', image_url: { url: bodyImageUrl } },
    { type: 'text', text: '=== MODEL PHOTO (extract ONLY the clothing from this photo, ignore their body) ===' },
    { type: 'image_url', image_url: { url: referenceImageUrl } },
    { type: 'text', text: '=== TARGET PERSON AGAIN (generate output matching THIS EXACT person, pose, and body shape) ===' },
    { type: 'image_url', image_url: { url: bodyImageUrl } },
  ]
}

export function buildStyleItemsContentParts(params: {
  bodyImageUrl: string
  clothingItems: ClothingItem[]
  clothingImageUrls: string[]
  prompt: string
}): OpenRouterContentPart[] {
  const sortedItems = sortClothingItemsForStyling(params.clothingItems)
  const parts: OpenRouterContentPart[] = [
    { type: 'text', text: params.prompt },
    { type: 'text', text: '=== ORIGINAL PHOTO (keep this person\'s face and body) ===' },
    { type: 'image_url', image_url: { url: params.bodyImageUrl } },
    { type: 'text', text: '=== CLOTHING ITEMS (apply these to the person) ===' },
  ]

  sortedItems.forEach((item, idx) => {
    const label = normalizeLabel(item)
    const imageUrl = params.clothingImageUrls[idx]
    if (!imageUrl) return

    parts.push({
      type: 'text',
      text: `ITEM ${idx + 1}: "${label}" - ${placementHint(item)}. Use EXACT color from this image:`,
    })
    parts.push({
      type: 'image_url',
      image_url: { url: imageUrl },
    })
  })

  return parts
}
