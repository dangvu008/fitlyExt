import { describe, expect, it } from 'vitest'

import {
  buildCopyOutfitContentParts,
  buildStyleItemsContentParts,
  buildTryOnPrompt,
  resolveTryOnMode,
} from '../supabase/functions/lib/legacy_prompt_builder.ts'

describe('reference prompt mapping', () => {
  it('maps single-item flow to copy_outfit by default', () => {
    const mode = resolveTryOnMode(undefined, [
      { category: 'top', image: 'https://example.com/shirt.jpg', name: 'Graphic Tee' },
    ])

    expect(mode).toBe('copy_outfit')
  })

  it('maps multi-item flow to style_items', () => {
    const mode = resolveTryOnMode(undefined, [
      { category: 'top', image: 'https://example.com/top.jpg', name: 'Top' },
      { category: 'bottom', image: 'https://example.com/bottom.jpg', name: 'Bottom' },
    ])

    expect(mode).toBe('style_items')
  })

  it('builds sandwich content parts for copy outfit mode', () => {
    const parts = buildCopyOutfitContentParts({
      bodyImageUrl: 'https://example.com/body.jpg',
      referenceImageUrl: 'https://example.com/outfit.jpg',
      prompt: 'OUTFIT TRANSFER - TWO-PHASE PROCESS',
    })

    expect(parts).toHaveLength(7)
    expect(parts[0].text).toContain('OUTFIT TRANSFER - TWO-PHASE PROCESS')
    expect(parts[2].image_url.url).toBe('https://example.com/body.jpg')
    expect(parts[4].image_url.url).toBe('https://example.com/outfit.jpg')
    expect(parts[6].image_url.url).toBe('https://example.com/body.jpg')
  })

  it('builds interleaved item labels and images for style mode', () => {
    const parts = buildStyleItemsContentParts({
      bodyImageUrl: 'https://example.com/body.jpg',
      prompt: 'VIRTUAL CLOTHING TRY-ON - STRICT ACCURACY REQUIRED',
      clothingItems: [
        { category: 'bottom', name: 'Blue Jeans', image: 'https://example.com/jeans.jpg' },
        { category: 'top', name: 'White Shirt', image: 'https://example.com/shirt.jpg' },
      ],
      clothingImageUrls: [
        'https://example.com/shirt.jpg',
        'https://example.com/jeans.jpg',
      ],
    })

    expect(parts[0].text).toContain('VIRTUAL CLOTHING TRY-ON - STRICT ACCURACY REQUIRED')
    expect(parts[2].image_url.url).toBe('https://example.com/body.jpg')
    expect(parts[4].text).toContain('White Shirt')
    expect(parts[5].image_url.url).toBe('https://example.com/shirt.jpg')
    expect(parts[6].text).toContain('Blue Jeans')
    expect(parts[7].image_url.url).toBe('https://example.com/jeans.jpg')
  })

  it('uses the reference repo prompt text for style mode', () => {
    const prompt = buildTryOnPrompt({
      systemPrompt: '',
      quality: 'standard',
      clothingItems: [
        { category: 'top', name: 'White Shirt', image: 'https://example.com/shirt.jpg' },
      ],
    })

    expect(prompt).toContain('VIRTUAL CLOTHING TRY-ON - STRICT ACCURACY REQUIRED')
    expect(prompt).toContain('IDENTITY PRESERVATION (CRITICAL)')
    expect(prompt).toContain('CLOTHING TO APPLY: White Shirt')
    expect(prompt).toContain('HEAD-TO-BODY ratio must remain identical')
    expect(prompt).toContain('hardhat, helmet, glasses, or safety gear')
  })
})
