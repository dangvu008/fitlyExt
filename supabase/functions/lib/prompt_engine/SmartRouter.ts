/**
 * File: prompt_engine/SmartRouter.ts
 * Purpose: TẦNG 1 — Pure code logic quyết định strategy + modules
 * Layer: Application
 * Cost: 0 (không gọi AI)
 */

import type { ImageAnalysis, RoutingPlan, PassConfig, ClothingItemAnalysis, ClothingType } from './types.ts'

// =============================================
// ITEM TYPE → MODULE MAPPING
// =============================================

const ITEM_MODULE_MAP: Record<string, string> = {
    top: 'ITEM_TOP',
    bottom: 'ITEM_BOTTOM',
    dress: 'ITEM_DRESS',
    jumpsuit: 'ITEM_DRESS',
    outerwear: 'ITEM_OUTERWEAR',
    shoes: 'ITEM_SHOES',
    hat: 'ITEM_HAT',
    eyewear: 'ITEM_EYEWEAR',
    bag: 'ITEM_BAG',
    belt: 'ITEM_BELT',
    scarf: 'ITEM_SCARF',
    jewelry: 'ITEM_JEWELRY',
    watch: 'ITEM_JEWELRY',
}

function getItemModule(itemType: string): string {
    return ITEM_MODULE_MAP[itemType] || 'ITEM_GENERIC'
}

// =============================================
// SMART ROUTER
// =============================================

export function route(analysis: ImageAnalysis): RoutingPlan {
    const product = analysis.image_a_product
    const person = analysis.image_b_person
    const compat = analysis.compatibility_check

    // ── Bước 1: Check nếu cần hỏi user ──
    if (compat.needs_user_input) {
        return { strategy: 'single_pass', passes: [], ask_user: compat.user_question }
    }

    if (!compat.can_try_on) {
        return {
            strategy: 'single_pass',
            passes: [],
            ask_user: getFriendlyMessage(analysis),
        }
    }

    // ── Bước 2: Thu thập modules cần thiết ──
    const modules: string[] = []

    // Noise cleanup modules
    const noise = product.noise_elements || []
    if (noise.some(n => ['shopping_ui', 'price_tag', 'heart_icon', 'rating_stars', 'app_border'].includes(n))) {
        modules.push('NOISE_CLEANUP_ECOMMERCE')
    }
    if (noise.some(n => ['username', 'like_count', 'share_button', 'caption_text'].includes(n))) {
        modules.push('NOISE_CLEANUP_SOCIAL')
    }
    if (noise.includes('watermark') || noise.includes('brand_logo')) {
        modules.push('NOISE_CLEANUP_WATERMARK')
    }
    if (noise.includes('livestream_overlay')) {
        modules.push('NOISE_CLEANUP_LIVESTREAM')
    }

    // Product source modules
    const src = product.source_type
    const srcMap: Record<string, string> = {
        flat_lay: 'PRODUCT_FLAT_LAY',
        mannequin: 'PRODUCT_MANNEQUIN',
        ghost_mannequin: 'PRODUCT_MANNEQUIN',
        in_store_hanger: 'PRODUCT_ON_HANGER',
        in_store_folded: 'PRODUCT_FOLDED',
        multi_angle_collage: 'PRODUCT_MULTI_ANGLE',
        model_action_pose: 'PRODUCT_MODEL_UNUSUAL_POSE',
        model_sitting: 'PRODUCT_MODEL_UNUSUAL_POSE',
        video_frame: 'PRODUCT_VIDEO_FRAME',
        cropped_partial: 'PRODUCT_CROPPED',
        brand_lifestyle: 'PRODUCT_ON_MODEL',
        professional_ecommerce: 'PRODUCT_ON_MODEL',
        lookbook_multi_model: 'PRODUCT_ON_MODEL',
        livestream_frame: 'PRODUCT_ON_MODEL',
        pinterest_collage: 'PRODUCT_ON_MODEL',
    }
    if (srcMap[src]) modules.push(srcMap[src])

    // Always add PRODUCT_ON_MODEL when the product image contains a human model
    // (even if source_type maps to a different module like PRODUCT_MODEL_UNUSUAL_POSE)
    if (product.model_in_product?.exists && !modules.includes('PRODUCT_ON_MODEL')) {
        modules.push('PRODUCT_ON_MODEL')
    }

    // Person issue modules
    const issues = person.photo_issues || []
    if (person.photo_type === 'mirror_selfie' || issues.includes('mirror_flip')) {
        modules.push('PERSON_MIRROR_SELFIE')
    }
    if (issues.includes('phone_blocking')) {
        modules.push('PERSON_PHONE_BLOCKING')
    }
    if (issues.includes('heavy_filter')) {
        modules.push('PERSON_HEAVY_FILTER')
    }
    if (issues.includes('multiple_people') || person.photo_type === 'group_photo') {
        modules.push('PERSON_GROUP_PHOTO')
    }
    if (issues.includes('holding_objects')) {
        modules.push('PERSON_HOLDING_OBJECTS')
    }
    if (person.photo_type === 'sitting') {
        modules.push('PERSON_SITTING')
    }
    if (person.photo_type === 'upper_body_only') {
        modules.push('PERSON_UPPER_BODY_ONLY')
    }

    // ── Bước 3: Quyết định strategy ──
    const outfitType = product.total_outfit_type
    const items = product.clothing_items

    let strategy: 'single_pass' | 'multi_pass'
    let passes: PassConfig[]

    if (['single_top', 'single_bottom', 'single_dress', 'single_outerwear', 'single_accessory'].includes(outfitType)) {
        // Đơn giản: 1 item → single pass
        strategy = 'single_pass'
        if (items.length > 0) modules.push(getItemModule(items[0].type))
        passes = [{ template: 'CORE_SINGLE_ITEM', modules: [...modules] }]

    } else if (outfitType === 'full_outfit_top_bottom') {
        // 2-3 items
        items.forEach(item => modules.push(getItemModule(item.type)))
        if (items.length <= 3) {
            strategy = 'single_pass'
            passes = [{ template: 'CORE_FULL_OUTFIT', modules: [...modules] }]
        } else {
            strategy = 'multi_pass'
            passes = planMultiPass(items, modules)
        }

    } else if (['full_outfit_with_outerwear', 'full_outfit_with_accessories'].includes(outfitType)) {
        strategy = 'multi_pass'
        passes = planMultiPass(items, modules)

    } else {
        // Default: full outfit single-pass
        strategy = 'single_pass'
        items.forEach(item => modules.push(getItemModule(item.type)))
        passes = [{ template: 'CORE_FULL_OUTFIT', modules: [...modules] }]
    }

    console.log(`[SmartRouter] Strategy: ${strategy}, Passes: ${passes.length}, Modules: ${modules.join(', ')}`)
    return { strategy, passes, ask_user: null }
}

// =============================================
// MULTI-PASS PLANNER
// =============================================

function planMultiPass(items: ClothingItemAnalysis[], baseModules: string[]): PassConfig[] {
    const pass1Items = items.filter(i => ['top', 'bottom', 'dress', 'jumpsuit'].includes(i.type))
    const pass2Items = items.filter(i => i.type === 'outerwear')
    const pass3Items = items.filter(i => ['shoes', 'hat', 'eyewear', 'bag', 'belt', 'scarf', 'jewelry', 'watch'].includes(i.type))

    const passes: PassConfig[] = []

    if (pass1Items.length > 0) {
        const mods = [...baseModules]
        pass1Items.forEach(item => mods.push(getItemModule(item.type)))
        passes.push({
            template: 'CORE_FULL_OUTFIT',
            modules: mods,
            items: pass1Items,
            note: 'Base clothing layer',
        })
    }

    if (pass2Items.length > 0) {
        passes.push({
            template: 'CORE_ADD_LAYER',
            modules: ['ITEM_OUTERWEAR', 'MULTI_PASS_CONTINUATION'],
            items: pass2Items,
            note: 'Outerwear layer — use output from pass 1 as base',
        })
    }

    if (pass3Items.length > 0) {
        const mods = ['MULTI_PASS_CONTINUATION']
        pass3Items.forEach(item => mods.push(getItemModule(item.type)))
        passes.push({
            template: 'CORE_ADD_ACCESSORIES',
            modules: mods,
            items: pass3Items,
            note: 'Accessories — use output from previous pass as base',
        })
    }

    return passes
}

// =============================================
// FRIENDLY MESSAGES
// =============================================

function getFriendlyMessage(analysis: ImageAnalysis): string {
    const person = analysis.image_b_person
    const product = analysis.image_a_product

    if (person.photo_type === 'face_only') {
        return 'Mình cần ảnh toàn thân để thử đồ cho bạn nhé! Với ảnh này mình có thể thử mũ hoặc kính cho bạn 😊'
    }

    if (product.clothing_items.length === 0) {
        return 'Hmm, hình như ảnh này không phải quần áo. Bạn thử chọn lại ảnh sản phẩm nhé!'
    }

    if (product.total_outfit_type === 'multiple_items_need_selection') {
        return 'Ảnh sản phẩm có nhiều bộ outfit. Bạn muốn thử bộ nào?'
    }

    const warnings = analysis.compatibility_check.warnings
    if (warnings.length > 0) {
        return `⚠️ ${warnings.join('. ')}`
    }

    return 'Không thể thử đồ với ảnh này. Bạn thử gửi ảnh khác nhé!'
}
