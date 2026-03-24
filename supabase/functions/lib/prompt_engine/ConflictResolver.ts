/**
 * File: prompt_engine/ConflictResolver.ts
 * Purpose: Pure code logic — detect and resolve clothing conflicts without AI
 * Layer: Application
 * Domain: Multi-Item Mix & Match
 *
 * Data Contract:
 * - Input:  MultiItemAnalysis from MultiItemAnalyzer
 * - Output: Resolved plan (updated items + passes) OR user questions
 *
 * Flow: Check conflicts → Auto-resolve layering → Ask user for ambiguous → Return plan
 * Cost: 0 (no AI calls — pure deterministic logic)
 */

import type {
    MultiItemAnalysis, ItemAnalysis, ConflictInfo,
    UserQuestion, InteractionRule,
} from './types.ts'

// =============================================
// LAYERING COMPATIBILITY TABLE
// =============================================

/** Pairs of sub_types that can layer (inner, outer) */
const LAYERING_VALID = new Set([
    // ── Classic layering ──
    'tshirt+blazer', 'tshirt+cardigan', 'tshirt+denim_jacket',
    'tshirt+leather_jacket', 'tshirt+bomber',
    'shirt+sweater', 'shirt+blazer', 'shirt+vest', 'shirt+cardigan',
    'tank_top+shirt', 'tank_top+blazer', 'tank_top+cardigan',
    'turtleneck+blazer', 'turtleneck+vest',
    'polo+blazer', 'polo+sweater',
    'blouse+blazer', 'blouse+cardigan',
    'crop_top+blazer', 'crop_top+cardigan', 'crop_top+denim_jacket',
    'hoodie+coat', 'hoodie+parka', 'hoodie+bomber',
    'dress+cardigan', 'dress+blazer', 'dress+denim_jacket',
    'dress+leather_jacket', 'dress+coat', 'dress+trench_coat',

    // ── Casual / Henley / Flannel layers ──
    'henley+flannel', 'henley+denim_jacket', 'henley+cardigan',
    'turtleneck+sweater', 'turtleneck+coat', 'turtleneck+puffer',
    'polo+vest', 'polo+windbreaker',

    // ── Korean / Oversized layers ──
    'tshirt+oversize_cardigan', 'tshirt+long_coat', 'tshirt+hoodie',
    'crop_top+oversized_blazer', 'crop_top+long_cardigan',
    'tank_top+oversized_shirt', 'tank_top+bomber',

    // ── Dress layers ──
    'dress+vest', 'dress+kimono', 'dress+puffer', 'dress+bomber',

    // ── Sport / Athleisure layers ──
    'sports_bra+hoodie', 'tank_top+track_jacket',
    'tshirt+windbreaker', 'tshirt+puffer',

    // ── Winter / Heavy layers ──
    'hoodie+denim_jacket', 'sweater+coat', 'sweater+parka',
    'sweater+blazer', 'sweater+vest',
    'shirt+puffer', 'blouse+coat', 'blouse+vest',
])

/** Material weight for layering order (lighter = inner) */
const MATERIAL_WEIGHT: Record<string, number> = {
    chiffon: 1, silk: 2, cotton: 3, jersey: 3, linen: 3,
    polyester: 3, satin: 2, knit: 4, denim: 5, corduroy: 5,
    leather: 6, wool: 6, tweed: 7, velvet: 5,
}

/** Categories that only allow 1 item at a time */
const SINGLE_SLOT_CATEGORIES = new Set([
    'bottom', 'dress', 'jumpsuit', 'shoes', 'hat', 'eyewear', 'belt', 'watch',
])

/** Categories that work as outerwear over other tops */
const OUTERWEAR_SUBTYPES = new Set([
    'blazer', 'cardigan', 'vest', 'denim_jacket', 'leather_jacket',
    'bomber', 'trench_coat', 'coat', 'parka', 'puffer', 'kimono',
    'hoodie', 'sweater',
])

// =============================================
// CONFLICT RESOLVER
// =============================================

export interface ResolvedPlan {
    status: 'resolved' | 'need_user_input'
    items: ItemAnalysis[]                  // Items to render (conflicts removed)
    removedItems: ItemAnalysis[]           // Items removed due to conflicts
    autoResolutions: string[]             // What was auto-resolved
    userQuestions: UserQuestion[]          // Questions for user (if status=need_user_input)
    interactions: InteractionRule[]        // Updated interactions
    warnings: string[]
}

export function resolveConflicts(analysis: MultiItemAnalysis): ResolvedPlan {
    const items = [...analysis.items]
    const conflicts = analysis.outfitPlan.conflicts
    const autoResolutions: string[] = []
    const userQuestions: UserQuestion[] = []
    const removedItems: ItemAnalysis[] = []
    const warnings: string[] = []

    // ─── Phase 1: Auto-resolve clear conflicts ───
    for (const conflict of conflicts) {
        const itemA = items.find(i => i.imageIndex === conflict.itemA)
        const itemB = items.find(i => i.imageIndex === conflict.itemB)
        if (!itemA || !itemB) continue

        const result = tryAutoResolve(itemA, itemB, conflict)

        if (result.resolved) {
            autoResolutions.push(result.message)
            if (result.remove) {
                removedItems.push(result.remove)
            }
        } else if (result.question) {
            userQuestions.push(result.question)
        }
    }

    // ─── Phase 2: Check for undetected conflicts ───
    const remainingItems = items.filter(i => !removedItems.includes(i))
    const additionalConflicts = detectAdditionalConflicts(remainingItems)
    for (const conflict of additionalConflicts) {
        const itemA = remainingItems.find(i => i.imageIndex === conflict.itemA)
        const itemB = remainingItems.find(i => i.imageIndex === conflict.itemB)
        if (!itemA || !itemB) continue

        const result = tryAutoResolve(itemA, itemB, conflict)
        if (result.resolved) {
            autoResolutions.push(result.message)
            if (result.remove) removedItems.push(result.remove)
        } else if (result.question) {
            userQuestions.push(result.question)
        }
    }

    // ─── Phase 3: Item count warning ───
    const activeItems = items.filter(i => !removedItems.includes(i))
    if (activeItems.length > 6) {
        warnings.push(
            `Bạn chọn ${activeItems.length} items — khá nhiều! ` +
            'Mình sẽ chia thành nhiều bước để chất lượng tốt nhất nhé. 🔥'
        )
    }

    // ─── Phase 4: Build interactions for remaining items ───
    const interactions = buildInteractions(activeItems)

    return {
        status: userQuestions.length > 0 ? 'need_user_input' : 'resolved',
        items: activeItems,
        removedItems,
        autoResolutions,
        userQuestions,
        interactions,
        warnings,
    }
}

// =============================================
// PRIVATE HELPERS
// =============================================

interface AutoResolveResult {
    resolved: boolean
    message: string
    remove?: ItemAnalysis
    question?: UserQuestion
}

function tryAutoResolve(
    itemA: ItemAnalysis,
    itemB: ItemAnalysis,
    conflict: ConflictInfo,
): AutoResolveResult {
    // ─── Case 1: Two tops → check layering ───
    if (itemA.category === 'top' && itemB.category === 'top') {
        return resolveDoubleTop(itemA, itemB)
    }

    // ─── Case 2: Dress + bottom → conflict ───
    if (
        (itemA.category === 'dress' && itemB.category === 'bottom') ||
        (itemA.category === 'bottom' && itemB.category === 'dress')
    ) {
        const dress = itemA.category === 'dress' ? itemA : itemB
        const bottom = itemA.category === 'bottom' ? itemA : itemB
        return {
            resolved: false,
            message: '',
            question: {
                text: 'Váy liền và quần/chân váy không mặc cùng được. Bạn muốn thử cái nào?',
                options: [
                    `Thử ${dress.subType} (${dress.colorPrimary})`,
                    `Thử ${bottom.subType} (${bottom.colorPrimary})`,
                    'So sánh cả 2 (tạo 2 ảnh riêng)',
                ],
                relatedItemIndexes: [dress.imageIndex, bottom.imageIndex],
            },
        }
    }

    // ─── Case 3: Dress + top → auto if outerwear-like ───
    if (
        (itemA.category === 'dress' && itemB.category === 'top') ||
        (itemA.category === 'top' && itemB.category === 'dress')
    ) {
        const top = itemA.category === 'top' ? itemA : itemB
        const dress = itemA.category === 'dress' ? itemA : itemB

        if (OUTERWEAR_SUBTYPES.has(top.subType)) {
            return {
                resolved: true,
                message: `Auto-layered: ${dress.subType} inside, ${top.subType} outside`,
            }
        }
        return {
            resolved: false,
            message: '',
            question: {
                text: `Bạn muốn phối ${top.subType} với ${dress.subType} thế nào?`,
                options: [
                    `Mặc ${top.subType} bên ngoài ${dress.subType}`,
                    `Chỉ mặc ${dress.subType}`,
                    `Chỉ mặc ${top.subType} (kết hợp với phần dưới khác)`,
                ],
                relatedItemIndexes: [top.imageIndex, dress.imageIndex],
            },
        }
    }

    // ─── Case 4: Same single-slot category (2 shoes, 2 hats...) ───
    if (itemA.category === itemB.category && SINGLE_SLOT_CATEGORIES.has(itemA.category)) {
        return {
            resolved: false,
            message: '',
            question: {
                text: `Bạn gửi 2 ${getCategoryLabel(itemA.category)}. Muốn thử cái nào?`,
                options: [
                    `Thử ${itemA.subType} (${itemA.colorPrimary})`,
                    `Thử ${itemB.subType} (${itemB.colorPrimary})`,
                    'So sánh cả 2 (tạo 2 ảnh riêng)',
                ],
                relatedItemIndexes: [itemA.imageIndex, itemB.imageIndex],
            },
        }
    }

    // ─── Default: ask user ───
    return {
        resolved: false,
        message: '',
        question: {
            text: `Mình không chắc cách phối ${itemA.subType} với ${itemB.subType}. Bạn muốn mặc thế nào?`,
            options: [
                'Mặc cả 2 cùng lúc',
                `Chỉ thử ${itemA.subType}`,
                `Chỉ thử ${itemB.subType}`,
            ],
            relatedItemIndexes: [itemA.imageIndex, itemB.imageIndex],
        },
    }
}

function resolveDoubleTop(itemA: ItemAnalysis, itemB: ItemAnalysis): AutoResolveResult {
    const pairKey = `${itemA.subType}+${itemB.subType}`
    const reversePairKey = `${itemB.subType}+${itemA.subType}`

    if (LAYERING_VALID.has(pairKey)) {
        return {
            resolved: true,
            message: `Auto-layered: ${itemA.subType} inside, ${itemB.subType} outside`,
        }
    }
    if (LAYERING_VALID.has(reversePairKey)) {
        return {
            resolved: true,
            message: `Auto-layered: ${itemB.subType} inside, ${itemA.subType} outside`,
        }
    }

    // Check if one is outerwear-like → auto layer
    if (OUTERWEAR_SUBTYPES.has(itemB.subType) && !OUTERWEAR_SUBTYPES.has(itemA.subType)) {
        return {
            resolved: true,
            message: `Auto-layered: ${itemA.subType} inside, ${itemB.subType} outside`,
        }
    }
    if (OUTERWEAR_SUBTYPES.has(itemA.subType) && !OUTERWEAR_SUBTYPES.has(itemB.subType)) {
        return {
            resolved: true,
            message: `Auto-layered: ${itemB.subType} inside, ${itemA.subType} outside`,
        }
    }

    // Can't auto-resolve → ask user
    return {
        resolved: false,
        message: '',
        question: {
            text: `Bạn muốn mặc '${itemA.subType}' và '${itemB.subType}' thế nào?`,
            options: [
                `Mặc ${itemA.subType} bên trong, ${itemB.subType} bên ngoài`,
                `Mặc ${itemB.subType} bên trong, ${itemA.subType} bên ngoài`,
                `Chỉ mặc ${itemA.subType}`,
                `Chỉ mặc ${itemB.subType}`,
                'So sánh: tạo 2 ảnh riêng để tôi chọn',
            ],
            relatedItemIndexes: [itemA.imageIndex, itemB.imageIndex],
        },
    }
}

function detectAdditionalConflicts(items: ItemAnalysis[]): ConflictInfo[] {
    const conflicts: ConflictInfo[] = []
    for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
            const a = items[i]
            const b = items[j]

            // Same single-slot
            if (a.category === b.category && SINGLE_SLOT_CATEGORIES.has(a.category)) {
                conflicts.push({
                    itemA: a.imageIndex,
                    itemB: b.imageIndex,
                    conflictType: 'same_slot',
                    description: `Both are ${a.category}`,
                    resolution: 'ask_user',
                })
            }

            // Dress + bottom
            if (
                (a.category === 'dress' && b.category === 'bottom') ||
                (a.category === 'bottom' && b.category === 'dress')
            ) {
                conflicts.push({
                    itemA: a.imageIndex,
                    itemB: b.imageIndex,
                    conflictType: 'physical_impossible',
                    description: 'Dress covers bottom area',
                    resolution: 'ask_user',
                })
            }
        }
    }
    return conflicts
}

function buildInteractions(items: ItemAnalysis[]): InteractionRule[] {
    const interactions: InteractionRule[] = []
    const top = items.find(i => i.category === 'top')
    const bottom = items.find(i => i.category === 'bottom')
    const outerwear = items.find(i => i.category === 'outerwear' || (i.category === 'top' && OUTERWEAR_SUBTYPES.has(i.subType)))
    const dress = items.find(i => i.category === 'dress')
    const shoes = items.find(i => i.category === 'shoes')
    const belt = items.find(i => i.category === 'belt')
    const scarf = items.find(i => i.category === 'scarf')
    const hat = items.find(i => i.category === 'hat')
    const eyewear = items.find(i => i.category === 'eyewear')
    const bag = items.find(i => i.category === 'bag')
    const watch = items.find(i => i.category === 'watch' || (i.category === 'jewelry' && i.subType === 'watch'))

    // Top ↔ Bottom
    if (top && bottom) {
        const hasBelt = !!belt
        interactions.push({
            between: [top.imageIndex, bottom.imageIndex],
            rule: hasBelt
                ? 'Top should be tucked in because belt is present'
                : 'Top hem overlaps bottom waistband naturally',
            styling: hasBelt ? 'tucked_in' : 'untucked',
        })
    }

    // Top ↔ Outerwear
    if (top && outerwear && top !== outerwear) {
        interactions.push({
            between: [top.imageIndex, outerwear.imageIndex],
            rule: 'Inner top visible at neckline, possibly cuffs and hemline',
            styling: 'collar_peek',
        })
    }

    // Dress ↔ Outerwear
    if (dress && outerwear) {
        interactions.push({
            between: [dress.imageIndex, outerwear.imageIndex],
            rule: 'Dress visible below outerwear hemline and at neckline',
            styling: 'dress_under_jacket',
        })
    }

    // Bottom ↔ Shoes
    if (bottom && shoes) {
        interactions.push({
            between: [bottom.imageIndex, shoes.imageIndex],
            rule: 'Pant hem meets shoe top naturally',
            styling: 'slight_stack',
        })
    }

    // Belt ↔ Bottom
    if (belt && bottom) {
        interactions.push({
            between: [belt.imageIndex, bottom.imageIndex],
            rule: 'Belt sits at the waistband of the bottom garment',
            styling: 'at_waistband',
        })
    }

    // ── NEW: Dress ↔ Belt ──
    if (dress && belt) {
        interactions.push({
            between: [dress.imageIndex, belt.imageIndex],
            rule: 'Belt cinches the dress at the waist, creating a defined silhouette. Fabric bloases slightly above belt.',
            styling: 'cinch_at_waist',
        })
    }

    // ── NEW: Scarf ↔ Top/Outerwear ──
    if (scarf && (outerwear || top)) {
        const interactWith = outerwear || top!
        interactions.push({
            between: [scarf.imageIndex, interactWith.imageIndex],
            rule: 'Scarf drapes around neck interacting with collar/neckline. If outerwear has collar, scarf sits inside or over the collar.',
            styling: outerwear ? 'scarf_over_collar' : 'scarf_at_neckline',
        })
    }

    // ── NEW: Hat ↔ Eyewear ──
    if (hat && eyewear) {
        interactions.push({
            between: [hat.imageIndex, eyewear.imageIndex],
            rule: 'Hat and eyewear coexist: brimmed hat may cast shadow on glasses frame. Sunglasses sit on face below brim or pushed up on brim.',
            styling: 'hat_above_glasses',
        })
    }

    // ── NEW: Bag (crossbody) ↔ Outerwear ──
    if (bag && outerwear) {
        interactions.push({
            between: [bag.imageIndex, outerwear.imageIndex],
            rule: 'Bag strap goes OVER the outerwear. Bag body at hip, OUTSIDE jacket. Strap visible crossing diagonally over chest.',
            styling: 'strap_over_jacket',
        })
    }

    // ── NEW: Watch ↔ Top (sleeve interaction) ──
    if (watch && (top || outerwear)) {
        const sleeveItem = outerwear || top!
        interactions.push({
            between: [watch.imageIndex, sleeveItem.imageIndex],
            rule: 'Watch on wrist: if long sleeves, watch peeks from under cuff or sleeve pushed up slightly above watch.',
            styling: 'peek_from_cuff',
        })
    }

    return interactions
}

function getCategoryLabel(category: string): string {
    const labels: Record<string, string> = {
        top: 'áo', bottom: 'quần/chân váy', dress: 'váy liền',
        shoes: 'đôi giày', hat: 'mũ', eyewear: 'kính',
        bag: 'túi', belt: 'thắt lưng', outerwear: 'áo khoác',
        scarf: 'khăn', jewelry: 'trang sức', watch: 'đồng hồ',
    }
    return labels[category] || category
}
