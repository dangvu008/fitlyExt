/**
 * File: prompt_engine/MultiPassPlanner.ts
 * Purpose: Group resolved items into sequential render passes for multi-item try-on
 * Layer: Application
 * Domain: Multi-Item Mix & Match
 *
 * Data Contract:
 * - Input:  Resolved ItemAnalysis[] + InteractionRule[]
 * - Output: MultiItemPass[] — ordered passes for sequential execution
 *
 * Flow: Group by layer → Split large groups → Chain pass outputs → Return plan
 * Cost: 0 (pure code logic)
 *
 * Strategy:
 *   Pass 1: Base clothing (tops + bottoms + dresses + belts) — max 3 items
 *   Pass 2: Mid layers (sweaters, vests) — if any
 *   Pass 3: Outerwear (jackets, coats) — if any
 *   Pass 4+: Shoes + accessories — grouped or split if >4
 *   Each pass output becomes next pass input (sequential chaining)
 */

import type { ItemAnalysis, MultiItemPass, InteractionRule } from './types.ts'

// =============================================
// CATEGORY GROUPING
// =============================================

const BASE_CLOTHING_CATEGORIES = new Set(['top', 'bottom', 'dress', 'jumpsuit'])
const MID_LAYER_SUBTYPES = new Set(['sweater', 'vest', 'hoodie'])
const OUTERWEAR_CATEGORIES = new Set(['outerwear'])
const SHOE_CATEGORIES = new Set(['shoes'])
const ACCESSORY_CATEGORIES = new Set(['hat', 'eyewear', 'bag', 'scarf', 'jewelry', 'watch'])
const BELT_CATEGORIES = new Set(['belt'])

// =============================================
// MULTI-PASS PLANNER
// =============================================

export function planPasses(
    items: ItemAnalysis[],
    interactions: InteractionRule[],
    options?: { preserveSlots?: string[] },
): MultiItemPass[] {
    const passes: MultiItemPass[] = []

    // ─── Group items by layer ───
    const groups: Record<string, ItemAnalysis[]> = {
        baseClothing: [],
        midLayer: [],
        outerwear: [],
        belt: [],
        shoes: [],
        accessories: [],
    }

    for (const item of items) {
        if (BASE_CLOTHING_CATEGORIES.has(item.category)) {
            groups.baseClothing.push(item)
        } else if (item.category === 'outerwear') {
            if (MID_LAYER_SUBTYPES.has(item.subType)) {
                groups.midLayer.push(item)
            } else {
                groups.outerwear.push(item)
            }
        } else if (BELT_CATEGORIES.has(item.category)) {
            groups.belt.push(item)
        } else if (SHOE_CATEGORIES.has(item.category)) {
            groups.shoes.push(item)
        } else if (ACCESSORY_CATEGORIES.has(item.category)) {
            groups.accessories.push(item)
        } else {
            // Unknown → treat as accessory
            groups.accessories.push(item)
        }
    }

    // ─── Determine template based on preserve mode ───
    const isHybrid = options?.preserveSlots && options.preserveSlots.length > 0

    // ═══ Pass 1: Base clothing (ALWAYS first) ═══
    if (groups.baseClothing.length > 0) {
        const passItems = [...groups.baseClothing]
        // Include belt with base clothing if tucking in
        if (groups.belt.length > 0) {
            passItems.push(...groups.belt)
            groups.belt = []
        }

        const relatedInteractions = getInteractionsFor(
            passItems.map(i => i.imageIndex),
            interactions,
        )

        passes.push({
            passNumber: 1,
            label: 'Base clothing',
            itemIndexes: passItems.map(i => i.imageIndex),
            template: isHybrid ? 'MULTI_ITEM_HYBRID_REPLACE' : 'MULTI_ITEM_BASE_CLOTHING',
            inputSource: 'ORIGINAL',
            preserveSlots: options?.preserveSlots,
            interactionRules: relatedInteractions,
        })
    }

    // ═══ Pass 2: Mid layer (if any) ═══
    if (groups.midLayer.length > 0) {
        passes.push({
            passNumber: passes.length + 1,
            label: 'Mid layer',
            itemIndexes: groups.midLayer.map(i => i.imageIndex),
            template: 'MULTI_ITEM_ADD_LAYER',
            inputSource: 'PREVIOUS_OUTPUT',
            interactionRules: getInteractionsFor(
                groups.midLayer.map(i => i.imageIndex),
                interactions,
            ),
        })
    }

    // ═══ Pass 3: Outerwear (if any) ═══
    if (groups.outerwear.length > 0) {
        passes.push({
            passNumber: passes.length + 1,
            label: 'Outerwear',
            itemIndexes: groups.outerwear.map(i => i.imageIndex),
            template: 'MULTI_ITEM_ADD_LAYER',
            inputSource: 'PREVIOUS_OUTPUT',
            interactionRules: getInteractionsFor(
                groups.outerwear.map(i => i.imageIndex),
                interactions,
            ),
        })
    }

    // ═══ Pass 4+: Shoes + belt + accessories ═══
    const remaining = [...groups.shoes, ...groups.belt, ...groups.accessories]
    if (remaining.length > 0) {
        if (remaining.length > 4) {
            // Split: shoes + belt first, then other accessories
            const mainItems = [...groups.shoes, ...groups.belt]
            if (mainItems.length > 0) {
                passes.push({
                    passNumber: passes.length + 1,
                    label: 'Shoes & belt',
                    itemIndexes: mainItems.map(i => i.imageIndex),
                    template: 'MULTI_ITEM_ADD_ACCESSORIES',
                    inputSource: 'PREVIOUS_OUTPUT',
                })
            }

            if (groups.accessories.length > 0) {
                passes.push({
                    passNumber: passes.length + 1,
                    label: 'Accessories',
                    itemIndexes: groups.accessories.map(i => i.imageIndex),
                    template: 'MULTI_ITEM_ADD_ACCESSORIES',
                    inputSource: 'PREVIOUS_OUTPUT',
                })
            }
        } else {
            passes.push({
                passNumber: passes.length + 1,
                label: 'Shoes & accessories',
                itemIndexes: remaining.map(i => i.imageIndex),
                template: 'MULTI_ITEM_ADD_ACCESSORIES',
                inputSource: 'PREVIOUS_OUTPUT',
            })
        }
    }

    // ─── Edge case: no base clothing, only accessories ───
    if (passes.length > 0 && passes[0].inputSource === 'PREVIOUS_OUTPUT') {
        passes[0].inputSource = 'ORIGINAL'
    }

    console.log(
        `[MultiPassPlanner] Planned ${passes.length} passes: ` +
        passes.map(p => `${p.label}(${p.itemIndexes.length})`).join(' → ')
    )

    return passes
}

// =============================================
// HELPERS
// =============================================

function getInteractionsFor(
    itemIndexes: number[],
    allInteractions: InteractionRule[],
): InteractionRule[] {
    const indexSet = new Set(itemIndexes)
    return allInteractions.filter(rule =>
        indexSet.has(rule.between[0]) || indexSet.has(rule.between[1])
    )
}
