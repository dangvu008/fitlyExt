// @ts-nocheck — This file runs with `deno test`, not IDE TypeScript checker
/**
 * File: prompt_engine/ConflictResolver.test.ts
 * Purpose: Unit tests for ConflictResolver — pure logic, no AI, no network
 * Run: deno test supabase/functions/lib/prompt_engine/ConflictResolver.test.ts
 */

import { assertEquals, assertExists } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { resolveConflicts, type ResolvedPlan } from './ConflictResolver.ts'
import type { MultiItemAnalysis, ItemAnalysis } from './types.ts'

// =============================================
// HELPERS — build test data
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

function makeAnalysis(items: ItemAnalysis[], conflicts: MultiItemAnalysis['outfitPlan']['conflicts'] = []): MultiItemAnalysis {
    return {
        person: {
            photoType: 'full_body_standing',
            currentClothing: { top: null, bottom: null, shoes: null, outerwear: null },
            bodyVisibleParts: ['head', 'upper_body', 'lower_body', 'feet'],
            photoIssues: ['none'],
        },
        items,
        outfitPlan: {
            conflicts,
            layerOrder: items.map((item, i) => ({
                imageIndex: item.imageIndex,
                layer: item.category,
                level: item.layerLevel,
            })),
            interactions: [],
            itemsToKeep: [],
            itemsToReplace: [],
            recommendedPasses: 1,
            passPlan: [{ pass: 1, items: items.map(i => i.imageIndex), description: 'All items' }],
            lightingReference: 'person_photo',
            overallFeasibility: 'high',
            warnings: [],
        },
        needsUserInput: false,
        userQuestions: [],
    }
}

// =============================================
// TEST SUITE: No Conflicts
// =============================================

Deno.test('ConflictResolver — top + bottom: no conflict', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'tshirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'jeans' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 2)
    assertEquals(result.removedItems.length, 0)
    assertEquals(result.userQuestions.length, 0)
})

Deno.test('ConflictResolver — top + bottom + shoes: no conflict', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'trousers' }),
        makeItem({ imageIndex: 3, category: 'shoes', subType: 'sneakers' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 3)
    assertEquals(result.userQuestions.length, 0)
})

Deno.test('ConflictResolver — dress + outerwear: no conflict', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'dress', subType: 'midi_dress' }),
        makeItem({ imageIndex: 2, category: 'outerwear', subType: 'blazer' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 2)
})

Deno.test('ConflictResolver — multiple accessories: no conflict', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'bag', subType: 'crossbody' }),
        makeItem({ imageIndex: 2, category: 'scarf', subType: 'silk_scarf' }),
        makeItem({ imageIndex: 3, category: 'jewelry', subType: 'necklace' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 3)
    assertEquals(result.userQuestions.length, 0)
})

// =============================================
// TEST SUITE: Auto-Resolvable Conflicts
// =============================================

Deno.test('ConflictResolver — tshirt + blazer: auto-layer', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'tshirt' }),
        makeItem({ imageIndex: 2, category: 'top', subType: 'blazer' }),
    ]
    const conflicts = [{
        itemA: 1, itemB: 2,
        conflictType: 'same_slot' as const,
        description: 'Both are tops',
        resolution: 'auto_layer' as const,
    }]
    const result = resolveConflicts(makeAnalysis(items, conflicts))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 2, 'Both items kept (layered)')
    assertEquals(result.autoResolutions.length >= 1, true, 'Should have auto-resolution message')
    assertEquals(result.autoResolutions[0].includes('Auto-layered'), true)
})

Deno.test('ConflictResolver — shirt + cardigan: auto-layer', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'top', subType: 'cardigan' }),
    ]
    const conflicts = [{
        itemA: 1, itemB: 2,
        conflictType: 'same_slot' as const,
        description: 'Both are tops',
        resolution: 'auto_layer' as const,
    }]
    const result = resolveConflicts(makeAnalysis(items, conflicts))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 2)
})

Deno.test('ConflictResolver — dress + blazer (outerwear-like top): auto-layer', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'dress', subType: 'midi_dress' }),
        makeItem({ imageIndex: 2, category: 'top', subType: 'blazer' }),
    ]
    const conflicts = [{
        itemA: 1, itemB: 2,
        conflictType: 'incompatible_style' as const,
        description: 'Dress and top',
        resolution: 'ask_user' as const,
    }]
    const result = resolveConflicts(makeAnalysis(items, conflicts))

    // Blazer is outerwear-like → auto-resolved
    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 2)
    assertEquals(result.autoResolutions.length >= 1, true)
})

// =============================================
// TEST SUITE: User Input Required
// =============================================

Deno.test('ConflictResolver — dress + bottom: asks user', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'dress', subType: 'midi_dress', colorPrimary: 'navy' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'jeans', colorPrimary: 'blue' }),
    ]
    const conflicts = [{
        itemA: 1, itemB: 2,
        conflictType: 'physical_impossible' as const,
        description: 'Dress covers bottom',
        resolution: 'ask_user' as const,
    }]
    const result = resolveConflicts(makeAnalysis(items, conflicts))

    assertEquals(result.status, 'need_user_input')
    assertEquals(result.userQuestions.length >= 1, true)
    assertExists(result.userQuestions[0].text)
    assertEquals(result.userQuestions[0].options.length >= 2, true)
})

Deno.test('ConflictResolver — 2 shoes: asks user to choose', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'shoes', subType: 'sneakers', colorPrimary: 'white' }),
        makeItem({ imageIndex: 2, category: 'shoes', subType: 'heels', colorPrimary: 'red' }),
    ]
    // Even without explicit conflicts, detectAdditionalConflicts should catch this
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'need_user_input')
    assertEquals(result.userQuestions.length >= 1, true)
    assertEquals(result.userQuestions[0].relatedItemIndexes.includes(1), true)
    assertEquals(result.userQuestions[0].relatedItemIndexes.includes(2), true)
})

Deno.test('ConflictResolver — 2 bottoms: asks user to choose', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'bottom', subType: 'jeans', colorPrimary: 'blue' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'skirt', colorPrimary: 'black' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'need_user_input')
    assertEquals(result.userQuestions.length >= 1, true)
})

Deno.test('ConflictResolver — 2 identical tops (tshirt + tshirt): asks user', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'tshirt', colorPrimary: 'white' }),
        makeItem({ imageIndex: 2, category: 'top', subType: 'tshirt', colorPrimary: 'navy' }),
    ]
    const conflicts = [{
        itemA: 1, itemB: 2,
        conflictType: 'same_slot' as const,
        description: 'Both are t-shirts',
        resolution: 'ask_user' as const,
    }]
    const result = resolveConflicts(makeAnalysis(items, conflicts))

    // Two t-shirts can't layer → ask user
    assertEquals(result.status, 'need_user_input')
    assertEquals(result.userQuestions.length >= 1, true)
})

// =============================================
// TEST SUITE: Interactions
// =============================================

Deno.test('ConflictResolver — top + bottom builds tucking interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'trousers' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.interactions.length >= 1, true, 'Should have top↔bottom interaction')
    const topBottomInteraction = result.interactions.find(i =>
        i.between.includes(1) && i.between.includes(2)
    )
    assertExists(topBottomInteraction)
})

Deno.test('ConflictResolver — top + outerwear builds collar_peek interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'outerwear', subType: 'blazer' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    const interaction = result.interactions.find(i =>
        i.between.includes(1) && i.between.includes(2)
    )
    assertExists(interaction)
    assertEquals(interaction!.styling, 'collar_peek')
})

Deno.test('ConflictResolver — bottom + shoes builds slight_stack interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'bottom', subType: 'jeans' }),
        makeItem({ imageIndex: 2, category: 'shoes', subType: 'boots' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    const interaction = result.interactions.find(i =>
        i.between.includes(1) && i.between.includes(2)
    )
    assertExists(interaction)
    assertEquals(interaction!.styling, 'slight_stack')
})

Deno.test('ConflictResolver — belt forces tucked_in interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'trousers' }),
        makeItem({ imageIndex: 3, category: 'belt', subType: 'leather_belt' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    const topBottomInteraction = result.interactions.find(i =>
        i.between.includes(1) && i.between.includes(2)
    )
    assertExists(topBottomInteraction)
    assertEquals(topBottomInteraction!.styling, 'tucked_in')
})

// =============================================
// TEST SUITE: Edge Cases
// =============================================

Deno.test('ConflictResolver — many items (>6) adds warning', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'jeans' }),
        makeItem({ imageIndex: 3, category: 'outerwear', subType: 'blazer' }),
        makeItem({ imageIndex: 4, category: 'shoes', subType: 'sneakers' }),
        makeItem({ imageIndex: 5, category: 'belt', subType: 'belt' }),
        makeItem({ imageIndex: 6, category: 'hat', subType: 'cap' }),
        makeItem({ imageIndex: 7, category: 'bag', subType: 'tote' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'resolved')
    assertEquals(result.warnings.length >= 1, true, 'Should warn about many items')
})

Deno.test('ConflictResolver — single item: no issues', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'tshirt' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 1)
    assertEquals(result.userQuestions.length, 0)
    assertEquals(result.autoResolutions.length, 0)
})

Deno.test('ConflictResolver — full outfit (5 items, no conflicts)', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'bottom', subType: 'chinos' }),
        makeItem({ imageIndex: 3, category: 'outerwear', subType: 'blazer' }),
        makeItem({ imageIndex: 4, category: 'shoes', subType: 'loafers' }),
        makeItem({ imageIndex: 5, category: 'belt', subType: 'leather_belt' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 5)
    assertEquals(result.interactions.length >= 3, true, 'Should have multiple interactions')
})

// =============================================
// TEST SUITE: New Interaction Pairs (P0)
// =============================================

Deno.test('ConflictResolver — scarf + top builds scarf_at_neckline interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'scarf', subType: 'silk_scarf' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    const interaction = result.interactions.find(i =>
        i.between.includes(2) && (i.between.includes(1))
    )
    assertExists(interaction, 'Should have scarf↔top interaction')
    assertEquals(interaction!.styling, 'scarf_at_neckline')
})

Deno.test('ConflictResolver — hat + eyewear builds hat_above_glasses interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'hat', subType: 'baseball_cap' }),
        makeItem({ imageIndex: 2, category: 'eyewear', subType: 'sunglasses' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    const interaction = result.interactions.find(i =>
        i.between.includes(1) && i.between.includes(2)
    )
    assertExists(interaction, 'Should have hat↔eyewear interaction')
    assertEquals(interaction!.styling, 'hat_above_glasses')
})

Deno.test('ConflictResolver — bag + outerwear builds strap_over_jacket interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'outerwear', subType: 'blazer' }),
        makeItem({ imageIndex: 2, category: 'bag', subType: 'crossbody' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    const interaction = result.interactions.find(i =>
        i.between.includes(1) && i.between.includes(2)
    )
    assertExists(interaction, 'Should have bag↔outerwear interaction')
    assertEquals(interaction!.styling, 'strap_over_jacket')
})

Deno.test('ConflictResolver — dress + belt builds cinch_at_waist interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'dress', subType: 'midi_dress' }),
        makeItem({ imageIndex: 2, category: 'belt', subType: 'leather_belt' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    const interaction = result.interactions.find(i =>
        i.between.includes(1) && i.between.includes(2)
    )
    assertExists(interaction, 'Should have dress↔belt interaction')
    assertEquals(interaction!.styling, 'cinch_at_waist')
})

Deno.test('ConflictResolver — watch + top builds peek_from_cuff interaction', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'shirt' }),
        makeItem({ imageIndex: 2, category: 'jewelry', subType: 'watch' }),
    ]
    const result = resolveConflicts(makeAnalysis(items))

    const interaction = result.interactions.find(i =>
        i.between.includes(1) && i.between.includes(2)
    )
    assertExists(interaction, 'Should have watch↔sleeve interaction')
    assertEquals(interaction!.styling, 'peek_from_cuff')
})

// =============================================
// TEST SUITE: New LAYERING_VALID Pairs
// =============================================

Deno.test('ConflictResolver — tshirt + hoodie: auto-layer (new pair)', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'tshirt' }),
        makeItem({ imageIndex: 2, category: 'top', subType: 'hoodie' }),
    ]
    const conflicts = [{
        itemA: 1, itemB: 2,
        conflictType: 'same_slot' as const,
        description: 'Both are tops',
        resolution: 'auto_layer' as const,
    }]
    const result = resolveConflicts(makeAnalysis(items, conflicts))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 2, 'Both items kept (layered)')
    assertEquals(result.autoResolutions.length >= 1, true)
    assertEquals(result.autoResolutions[0].includes('Auto-layered'), true)
})

Deno.test('ConflictResolver — turtleneck + puffer: auto-layer (new pair)', () => {
    const items = [
        makeItem({ imageIndex: 1, category: 'top', subType: 'turtleneck' }),
        makeItem({ imageIndex: 2, category: 'top', subType: 'puffer' }),
    ]
    const conflicts = [{
        itemA: 1, itemB: 2,
        conflictType: 'same_slot' as const,
        description: 'Both are tops',
        resolution: 'auto_layer' as const,
    }]
    const result = resolveConflicts(makeAnalysis(items, conflicts))

    assertEquals(result.status, 'resolved')
    assertEquals(result.items.length, 2, 'Both items kept (layered)')
    assertEquals(result.autoResolutions.length >= 1, true)
})
