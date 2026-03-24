// @ts-nocheck — This file runs with `deno test`, not IDE TypeScript checker
/**
 * File: prompt_engine/MultiPassPlanner.test.ts
 * Purpose: Unit tests for MultiPassPlanner — pure logic, no AI, no network
 * Run: deno test supabase/functions/lib/prompt_engine/MultiPassPlanner.test.ts
 */

import { assertEquals, assertExists } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { planPasses } from './MultiPassPlanner.ts'
import type { ItemAnalysis, InteractionRule, MultiItemPass } from './types.ts'

// =============================================
// HELPERS
// =============================================

function makeItem(overrides: Partial<ItemAnalysis> & { imageIndex: number; category: string }): ItemAnalysis {
    return {
        imageIndex: overrides.imageIndex,
        category: overrides.category as ItemAnalysis['category'],
        subType: overrides.subType || overrides.category,
        layerLevel: overrides.layerLevel ?? 1,
        colorPrimary: overrides.colorPrimary || 'black',
        pattern: overrides.pattern || 'solid',
        materialAppearance: overrides.materialAppearance || 'cotton',
        keyDetails: overrides.keyDetails || '',
        sourceLighting: overrides.sourceLighting || 'studio_cool',
        extractionDifficulty: overrides.extractionDifficulty || 'easy',
    }
}

function makeInteraction(a: number, b: number, rule = 'test', styling = 'test'): InteractionRule {
    return { between: [a, b], rule, styling }
}

// =============================================
// TEST SUITE: Basic Pass Planning
// =============================================

Deno.test('MultiPassPlanner — single top: 1 pass', () => {
    const items = [makeItem({ imageIndex: 1, category: 'top', subType: 'tshirt' })]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 1)
    assertEquals(passes[0].label, 'Base clothing')
    assertEquals(passes[0].inputSource, 'ORIGINAL')
    assertEquals(passes[0].template, 'MULTI_ITEM_BASE_CLOTHING')
    assertEquals(passes[0].itemIndexes, [1])
})

Deno.test('MultiPassPlanner — top + bottom: 1 pass (same group)', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top' }),
        makeItem({ imageIndex: 2, category: 'bottom' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 1)
    assertEquals(passes[0].label, 'Base clothing')
    assertEquals(passes[0].itemIndexes.length, 2)
    assertEquals(passes[0].itemIndexes.includes(1), true)
    assertEquals(passes[0].itemIndexes.includes(2), true)
})

Deno.test('MultiPassPlanner — top + bottom + shoes: 2 passes', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top' }),
        makeItem({ imageIndex: 2, category: 'bottom' }),
        makeItem({ imageIndex: 3, category: 'shoes' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 2)
    assertEquals(passes[0].label, 'Base clothing')
    assertEquals(passes[0].inputSource, 'ORIGINAL')
    assertEquals(passes[1].label, 'Shoes & accessories')
    assertEquals(passes[1].inputSource, 'PREVIOUS_OUTPUT')
})

Deno.test('MultiPassPlanner — dress only: 1 pass', () => {
    const items = [makeItem({ imageIndex: 1, category: 'dress' })]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 1)
    assertEquals(passes[0].label, 'Base clothing')
    assertEquals(passes[0].template, 'MULTI_ITEM_BASE_CLOTHING')
})

// =============================================
// TEST SUITE: Multi-Layer Passes
// =============================================

Deno.test('MultiPassPlanner — top + bottom + blazer: 2 passes (base + outer)', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'jeans' }),
        makeItem({ imageIndex: 3, category: 'outerwear', subType: 'blazer' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 2)
    assertEquals(passes[0].label, 'Base clothing')
    assertEquals(passes[0].itemIndexes.includes(1), true)
    assertEquals(passes[0].itemIndexes.includes(2), true)
    assertEquals(passes[1].label, 'Outerwear')
    assertEquals(passes[1].itemIndexes, [3])
    assertEquals(passes[1].template, 'MULTI_ITEM_ADD_LAYER')
    assertEquals(passes[1].inputSource, 'PREVIOUS_OUTPUT')
})

Deno.test('MultiPassPlanner — sweater goes to mid layer pass', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'outerwear', subType: 'sweater' }),
        makeItem({ imageIndex: 3, category: 'outerwear', subType: 'coat' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 3)
    assertEquals(passes[0].label, 'Base clothing')     // shirt
    assertEquals(passes[1].label, 'Mid layer')          // sweater
    assertEquals(passes[2].label, 'Outerwear')          // coat
})

Deno.test('MultiPassPlanner — full outfit (top + bottom + sweater + coat + shoes + hat)', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'tshirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'jeans' }),
        makeItem({ imageIndex: 3, category: 'outerwear', subType: 'hoodie' }),
        makeItem({ imageIndex: 4, category: 'outerwear', subType: 'parka' }),
        makeItem({ imageIndex: 5, category: 'shoes', subType: 'boots' }),
        makeItem({ imageIndex: 6, category: 'hat', subType: 'beanie' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 4)
    assertEquals(passes[0].label, 'Base clothing')     // tshirt + jeans
    assertEquals(passes[1].label, 'Mid layer')          // hoodie
    assertEquals(passes[2].label, 'Outerwear')          // parka
    assertEquals(passes[3].label, 'Shoes & accessories') // boots + beanie
})

// =============================================
// TEST SUITE: Belt Grouping
// =============================================

Deno.test('MultiPassPlanner — belt groups with base clothing', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top' }),
        makeItem({ imageIndex: 2, category: 'bottom' }),
        makeItem({ imageIndex: 3, category: 'belt' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 1, 'Belt should be grouped with base clothing')
    assertEquals(passes[0].itemIndexes.includes(3), true)
    assertEquals(passes[0].itemIndexes.length, 3)
})

// =============================================
// TEST SUITE: Accessories Splitting
// =============================================

Deno.test('MultiPassPlanner — many accessories (>4) splits into 2 passes', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'shoes', subType: 'sneakers' }),
        makeItem({ imageIndex: 2, category: 'hat', subType: 'cap' }),
        makeItem({ imageIndex: 3, category: 'bag', subType: 'tote' }),
        makeItem({ imageIndex: 4, category: 'eyewear', subType: 'sunglasses' }),
        makeItem({ imageIndex: 5, category: 'scarf', subType: 'wool_scarf' }),
        makeItem({ imageIndex: 6, category: 'jewelry', subType: 'necklace' }),
    ]
    const passes = planPasses(items, [])

    // With >4 remaining and shoes present: shoes first, then accessories
    assertEquals(passes.length >= 2, true, 'Should split many accessories')
    assertEquals(passes[0].inputSource, 'ORIGINAL', 'First pass is always ORIGINAL')
})

Deno.test('MultiPassPlanner — few accessories (<=4) in single pass', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'shoes', subType: 'sneakers' }),
        makeItem({ imageIndex: 2, category: 'hat', subType: 'cap' }),
        makeItem({ imageIndex: 3, category: 'bag', subType: 'tote' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 1)
    assertEquals(passes[0].template, 'MULTI_ITEM_ADD_ACCESSORIES')
})

// =============================================
// TEST SUITE: Hybrid Mode (Preserve Slots)
// =============================================

Deno.test('MultiPassPlanner — hybrid mode uses HYBRID_REPLACE template', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
    ]
    const passes = planPasses(items, [], { preserveSlots: ['bottom', 'shoes'] })

    assertEquals(passes.length, 1)
    assertEquals(passes[0].template, 'MULTI_ITEM_HYBRID_REPLACE')
    assertEquals(passes[0].preserveSlots?.includes('bottom'), true)
    assertEquals(passes[0].preserveSlots?.includes('shoes'), true)
})

Deno.test('MultiPassPlanner — no hybrid without preserveSlots', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes[0].template, 'MULTI_ITEM_BASE_CLOTHING')
})

// =============================================
// TEST SUITE: Interaction Filtering
// =============================================

Deno.test('MultiPassPlanner — interactions are filtered per pass', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'jeans' }),
        makeItem({ imageIndex: 3, category: 'shoes', subType: 'boots' }),
    ]
    const interactions = [
        makeInteraction(1, 2, 'top meets bottom', 'tucked'),
        makeInteraction(2, 3, 'pant meets shoe', 'stack'),
    ]
    const passes = planPasses(items, interactions)

    // Pass 1 (base: top + bottom) should get both interactions
    // (filter matches any index in the pass, so [1,2] matches both rules)
    const pass1Interactions = passes[0].interactionRules || []
    assertEquals(pass1Interactions.length >= 1, true)
    const hasTopBottom = pass1Interactions.some(i => i.between.includes(1) && i.between.includes(2))
    assertEquals(hasTopBottom, true)

    // Pass 2 (shoes & accessories) — accessory passes don't carry formal interactions by design
    assertEquals(passes.length, 2)
    const pass2Interactions = passes[1].interactionRules || []
    assertEquals(pass2Interactions.length, 0, 'Accessory passes do not carry interaction rules')
})

// =============================================
// TEST SUITE: Sequential Chaining
// =============================================

Deno.test('MultiPassPlanner — passes chain correctly (ORIGINAL → PREVIOUS_OUTPUT)', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top' }),
        makeItem({ imageIndex: 2, category: 'bottom' }),
        makeItem({ imageIndex: 3, category: 'outerwear', subType: 'coat' }),
        makeItem({ imageIndex: 4, category: 'shoes' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes[0].inputSource, 'ORIGINAL', 'First pass always uses original')
    for (let i = 1; i < passes.length; i++) {
        assertEquals(passes[i].inputSource, 'PREVIOUS_OUTPUT', `Pass ${i + 1} uses previous output`)
    }
})

Deno.test('MultiPassPlanner — pass numbers are sequential', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top' }),
        makeItem({ imageIndex: 2, category: 'outerwear', subType: 'sweater' }),
        makeItem({ imageIndex: 3, category: 'outerwear', subType: 'coat' }),
        makeItem({ imageIndex: 4, category: 'shoes' }),
    ]
    const passes = planPasses(items, [])

    passes.forEach((pass, i) => {
        assertEquals(pass.passNumber, i + 1, `Pass number should be ${i + 1}`)
    })
})

// =============================================
// TEST SUITE: Edge Cases
// =============================================

Deno.test('MultiPassPlanner — empty items: no passes', () => {
    const passes = planPasses([], [])
    assertEquals(passes.length, 0)
})

Deno.test('MultiPassPlanner — only accessories, first pass gets ORIGINAL', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'hat', subType: 'cap' }),
        makeItem({ imageIndex: 2, category: 'bag', subType: 'tote' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 1)
    assertEquals(passes[0].inputSource, 'ORIGINAL', 'Edge case: no base clothing, accessories are ORIGINAL')
})

Deno.test('MultiPassPlanner — jumpsuit treated as base clothing', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'jumpsuit', subType: 'denim_jumpsuit' }),
        makeItem({ imageIndex: 2, category: 'shoes', subType: 'sandals' }),
    ]
    const passes = planPasses(items, [])

    assertEquals(passes.length, 2)
    assertEquals(passes[0].label, 'Base clothing')
    assertEquals(passes[0].itemIndexes, [1])
})
