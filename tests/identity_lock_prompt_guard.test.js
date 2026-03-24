import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  buildIdentityRefinementContentParts,
  buildIdentityVerificationContentParts,
} from '../supabase/functions/lib/identity_lock_guard.ts'

describe('identity lock prompt guard', () => {
  it('verification guard rejects body proportion drift', () => {
    const parts = buildIdentityVerificationContentParts({
      originalPersonImageUrl: 'https://example.com/person.jpg',
      candidateResultImageUrl: 'https://example.com/result.jpg',
    })

    expect(parts[0].text).toContain('HEAD-TO-BODY PROPORTION LOCK')
    expect(parts[0].text).toContain('shoulder width and torso width')
    expect(parts[0].text).toContain('hardhat, helmet, hat, glasses, or safety gear')
  })

  it('refinement guard restores original body geometry', () => {
    const parts = buildIdentityRefinementContentParts({
      draftResultImageUrl: 'https://example.com/draft.jpg',
      originalPersonImageUrl: 'https://example.com/person.jpg',
      clothingReferenceImageUrls: ['https://example.com/shirt.jpg'],
      clothingReferenceLabels: ['REFERENCE ITEM 1: Blue Shirt'],
    })

    expect(parts[0].text).toContain('NON-NEGOTIABLE BODY GEOMETRY LOCK')
    expect(parts[0].text).toContain('Do NOT slim the body, enlarge the head')
    expect(parts[0].text).toContain('hardhat, helmet, hat, glasses, or safety gear')
  })

  it('replicate fallback prompts carry the same geometry checks', () => {
    const verifierSrc = readFileSync(
      resolve(process.cwd(), 'supabase/functions/lib/prompt_engine/IdentityVerifier.ts'),
      'utf8',
    )
    const refinerSrc = readFileSync(
      resolve(process.cwd(), 'supabase/functions/lib/prompt_engine/IdentityRefiner.ts'),
      'utf8',
    )

    expect(verifierSrc).toContain('Head-to-body ratio')
    expect(verifierSrc).toContain('hardhat, helmet, hat, glasses, or safety gear')
    expect(refinerSrc).toContain('NON-NEGOTIABLE BODY GEOMETRY LOCK')
    expect(refinerSrc).toContain('Do NOT slim the body, enlarge the head')
  })
})
