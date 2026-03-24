/**
 * File: prompt_engine/VisionAnalyzer.ts
 * Purpose: Phân tích ảnh đầu vào + metadata từ client để suy luận SceneContext.
 * Layer: Application
 * Domain: Try-On Prompt Generation
 *
 * V1: Dùng metadata từ client + heuristics đơn giản.
 * V2 (tương lai): Gọi Gemini-Flash 8B hoặc Vision API để detect tự động.
 */

import { SceneContext, ClothingCategory, OutfitMode } from './types.ts'

/** Metadata mà client có thể gửi kèm request */
export interface ClientHints {
    /** Ảnh toàn thân hay bán thân? */
    bodyType?: 'full' | 'half'
    /** Tư thế đặc biệt */
    pose?: 'standing' | 'sitting' | 'angled'
    /** Đồ hiện tại rộng/dày không? */
    currentClothingBulky?: boolean
    /** Ảnh có nhiều người? */
    multiplePeople?: boolean
    /** Ảnh sản phẩm có watermark? */
    productHasWatermark?: boolean
    /** Ảnh sản phẩm bị crop? */
    productIsCropped?: boolean
    /** Ảnh sản phẩm có nhiều variant màu? */
    productMultipleVariants?: boolean
    /** Quần áo có chữ/logo? */
    hasGraphicText?: boolean
    /** Quần áo vải trong suốt? */
    hasSheerFabric?: boolean
    /** Person đang đội mũ/nón/helmet? */
    isWearingHeadwear?: boolean
    /** Model trên ảnh quần áo đội mũ? */
    clothingModelHasHeadwear?: boolean
}

export class VisionAnalyzer {

    /**
     * Phân tích ngữ cảnh từ ảnh + client hints + danh sách category
     */
    public async analyzeScene(
        modelImageUrl: string,
        clothingImageUrls: string[],
        categories: ClothingCategory[],
        clientHints?: ClientHints
    ): Promise<SceneContext> {

        console.log('[VisionAnalyzer] Analyzing...', {
            model: modelImageUrl.substring(0, 60),
            items: clothingImageUrls.length,
            categories,
            hints: clientHints ?? 'none',
        })

        const ctx: SceneContext = {
            // Nhóm 3: User image
            hasMultiplePeople: clientHints?.multiplePeople ?? false,
            hasMirrors: false, // V2: detect from image
            lighting: 'unknown',
            isHalfBody: clientHints?.bodyType === 'half',
            isAngledPose: clientHints?.pose === 'angled',
            isSitting: clientHints?.pose === 'sitting',
            isWearingBulkyClothes: clientHints?.currentClothingBulky ?? false,
            isWearingHeadwear: clientHints?.isWearingHeadwear ?? false,
            clothingModelHasHeadwear: clientHints?.clothingModelHasHeadwear ?? false,
            isLowQuality: false, // V2: detect from image resolution

            // Nhóm 4: Product image
            garmentComplexity: clothingImageUrls.length > 2 ? 'high' : 'normal',
            needsTextPreservation: clientHints?.hasGraphicText ?? false,
            needsTransparencyPreservation: clientHints?.hasSheerFabric ?? false,
            hasWatermark: clientHints?.productHasWatermark ?? false,
            isCroppedProduct: clientHints?.productIsCropped ?? false,
            hasMultipleVariants: clientHints?.productMultipleVariants ?? false,
        }

        // ── Heuristic: Jewelry/accessories = always high complexity ──
        const fineCategories: ClothingCategory[] = ['jewelry', 'eyewear']
        if (categories.some(c => fineCategories.includes(c))) {
            ctx.garmentComplexity = 'high'
        }

        // ── Heuristic: Hat in categories = clothing model likely has headwear ──
        if (categories.includes('hat')) {
            ctx.clothingModelHasHeadwear = true
        }

        console.log('[VisionAnalyzer] SceneContext:', JSON.stringify(ctx))
        return ctx
    }

    /**
     * Suy luận OutfitMode từ danh sách categories
     */
    public inferOutfitMode(categories: ClothingCategory[], transferMode?: string): OutfitMode {
        if (transferMode === 'full_outfit') return 'full_transfer'
        if (categories.length === 1) return 'single_item'

        const hasTop = categories.includes('top')
        const hasBottom = categories.includes('bottom')
        const hasDress = categories.includes('dress')
        const hasOuterwear = categories.includes('outerwear')
        const hasShoes = categories.includes('shoes')
        const hasAccessories = categories.some(c =>
            ['hat', 'eyewear', 'bag', 'jewelry', 'scarf', 'belt', 'accessories'].includes(c)
        )

        if (hasDress && hasOuterwear) return 'dress_outerwear'
        if ((hasTop || hasDress) && hasOuterwear) return 'layering'
        if (hasTop && hasBottom && hasShoes) return 'full_outfit'
        if (hasTop && hasBottom) return 'combo_top_bottom'
        if (hasAccessories && (hasTop || hasBottom || hasDress)) return 'outfit_accessory'

        return 'single_item'
    }
}
