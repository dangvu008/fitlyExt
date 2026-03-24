/**
 * File: prompt_engine/Pipeline.ts
 * Purpose: Orchestrator — kết nối 4 tầng thành 1 flow hoàn chỉnh
 * Layer: Application
 *
 * Flow: InputAnalyzer → SmartRouter → PromptAssembler → [Gemini Generate] → Validator → [Auto-Retry]
 */

import type { ImageAnalysis, PipelineResult, MultiItemPipelineResult } from './types.ts'
import { InputAnalyzer } from './InputAnalyzer.ts'
import { MultiItemAnalyzer } from './MultiItemAnalyzer.ts'
import { resolveConflicts } from './ConflictResolver.ts'
import { planPasses } from './MultiPassPlanner.ts'
import { route } from './SmartRouter.ts'
import { PromptAssembler } from './PromptAssembler.ts'
import { assembleMultiItemPass } from './PromptAssembler.ts'
import { Validator } from './Validator.ts'
import { PersonDescriber } from './PersonDescriber.ts'
import { IdentityVerifier } from './IdentityVerifier.ts'
import { IdentityRefiner } from './IdentityRefiner.ts'
import { EMERGENCY_FACE_LOCK } from './prompts/base.ts'

// =============================================
// PIPELINE CONFIG
// =============================================

interface PipelineConfig {
    replicateApiKey: string
    /** Bật/tắt Tầng 0 — InputAnalyzer (tốn thêm 1 API call) */
    enableAnalyzer: boolean
    /** Bật/tắt Tầng 3 — Validator (tốn thêm 1 API call per attempt) */
    enableValidator: boolean
    /** Bật/tắt 2-pass: describe person trước khi generate (tốn thêm 1 cheap API call) */
    enableDescribePass: boolean
    /** Bật/tắt identity verification sau khi generate (1 cheap API call + 1 generation nếu MISMATCH) */
    enableIdentityVerification: boolean
    /** Số lần retry tối đa nếu validation fail */
    maxRetries: number
    /** Model dùng cho image generation */
    replicateModel: string
}

const DEFAULT_CONFIG: PipelineConfig = {
    replicateApiKey: '',
    enableAnalyzer: true,
    enableValidator: false, // Tắt mặc định để tiết kiệm gems — bật khi quality=hd
    enableDescribePass: true, // 2-pass: mô tả person trước khi generate — giảm identity drift
    enableIdentityVerification: true, // Verify face match sau khi generate — ported từ fitly-source
    maxRetries: 1,
    replicateModel: 'google/gemini-2.5-flash-image',
}

// =============================================
// PIPELINE ORCHESTRATOR
// =============================================

export class TryOnPipeline {
    private config: PipelineConfig
    private analyzer: InputAnalyzer
    private validator: Validator
    private describer: PersonDescriber
    private identityVerifier: IdentityVerifier
    private identityRefiner: IdentityRefiner

    constructor(config: Partial<PipelineConfig> & { replicateApiKey: string }) {
        this.config = { ...DEFAULT_CONFIG, ...config }
        this.analyzer = new InputAnalyzer(this.config.replicateApiKey)
        this.validator = new Validator(this.config.replicateApiKey)
        this.describer = new PersonDescriber(this.config.replicateApiKey)
        this.identityVerifier = new IdentityVerifier(this.config.replicateApiKey)
        this.identityRefiner = new IdentityRefiner(this.config.replicateApiKey, this.config.replicateModel)
    }

    /**
     * Main entry point — chạy toàn bộ pipeline
     */
    async execute(
        productImageUrl: string,
        personImageUrl: string,
        generateImage: (prompt: string, imageUrls: string[]) => Promise<string>,
    ): Promise<PipelineResult> {
        const start = Date.now()
        const appliedModules: string[] = []

        try {
            // ═══ TẦNG 0: Analyze ═══
            let analysis: ImageAnalysis
            if (this.config.enableAnalyzer) {
                console.log('[Pipeline] ▶ TẦNG 0: Input Analyzer')
                analysis = await this.analyzer.analyze(productImageUrl, personImageUrl)
            } else {
                console.log('[Pipeline] ⏭️ TẦNG 0 SKIPPED (disabled)')
                analysis = this.analyzer['fallbackAnalysis']() // Use fallback
            }

            // Check: Cần hỏi user?
            if (analysis.compatibility_check.needs_user_input) {
                return {
                    image: null,
                    message: analysis.compatibility_check.user_question || 'Cần thêm thông tin từ bạn.',
                    status: 'need_input',
                    processingTimeMs: Date.now() - start,
                }
            }

            // Check: Có thể try-on?
            if (!analysis.compatibility_check.can_try_on) {
                return {
                    image: null,
                    message: this.getFriendlyMessage(analysis),
                    status: 'impossible',
                    processingTimeMs: Date.now() - start,
                }
            }

            // ═══ TẦNG 1: Route ═══
            console.log('[Pipeline] ▶ TẦNG 1: Smart Router')
            const plan = route(analysis)

            if (plan.ask_user) {
                return {
                    image: null,
                    message: plan.ask_user,
                    status: 'need_input',
                    processingTimeMs: Date.now() - start,
                }
            }

            // ═══ TẦNG 1.5: Describe Person (2-pass identity anchor) ═══
            let personAnchor = ''
            if (this.config.enableDescribePass) {
                console.log('[Pipeline] ▶ TẦNG 1.5: Person Describer (2-pass)')
                const description = await this.describer.describe(personImageUrl)
                personAnchor = PersonDescriber.formatAsPromptBlock(description)
                if (description.fromVision) {
                    console.log(`[Pipeline] ✅ Person anchor: ${description.descriptionText.length} chars`)
                } else {
                    console.log('[Pipeline] ⚠️ Person describer failed, proceeding without anchor')
                }
            }

            // ═══ TẦNG 2: Execute ═══
            console.log(`[Pipeline] ▶ TẦNG 2: Prompt Executor (${plan.strategy}, ${plan.passes.length} pass(es))`)
            const assembler = new PromptAssembler(analysis)

            let resultImageUrl: string
            let warning: string | undefined
            let promptUsed = ''

            if (plan.strategy === 'single_pass') {
                // Single pass
                const pass = plan.passes[0]
                let prompt = assembler.assemble(pass, undefined, undefined, personAnchor)
                promptUsed = prompt
                appliedModules.push(...pass.modules)

                const result = await this.executeWithValidation(
                    prompt,
                    [personImageUrl, productImageUrl],  // ✅ Person first — Gemini anchors on canvas
                    generateImage,
                    productImageUrl,
                    personImageUrl,
                )
                resultImageUrl = result.imageUrl
                warning = result.warning
            } else {
                // Multi-pass
                let currentPersonUrl = personImageUrl
                let lastResult: { imageUrl: string; warning?: string } = { imageUrl: '' }
                const passPrompts: string[] = []

                for (let i = 0; i < plan.passes.length; i++) {
                    const pass = plan.passes[i]
                    // Inject person anchor on first pass only (subsequent passes use previous output as canvas)
                    const passAnchor = i === 0 ? personAnchor : undefined
                    let prompt = assembler.assemble(pass, i + 1, plan.passes.length, passAnchor)
                    passPrompts.push(prompt)
                    appliedModules.push(...pass.modules)

                    console.log(`[Pipeline] 🔄 Multi-pass ${i + 1}/${plan.passes.length}: ${pass.note || pass.template}`)

                    lastResult = await this.executeWithValidation(
                        prompt,
                        [currentPersonUrl, productImageUrl],  // ✅ Person first — Gemini anchors on canvas
                        generateImage,
                        productImageUrl,
                        currentPersonUrl,
                    )
                    currentPersonUrl = lastResult.imageUrl // Output → next input
                }

                resultImageUrl = lastResult.imageUrl
                warning = lastResult.warning
                promptUsed = passPrompts.join('\n\n--- PASS ---\n\n')
            }

            return {
                image: resultImageUrl,
                message: 'Đây là kết quả thử đồ của bạn! 🎉',
                status: 'success',
                warning,
                appliedModules,
                promptUsed,
                processingTimeMs: Date.now() - start,
            }

        } catch (error) {
            console.error('[Pipeline] ❌ Pipeline error:', error)
            return {
                image: null,
                message: 'Có lỗi xảy ra trong quá trình xử lý. Vui lòng thử lại.',
                status: 'error',
                processingTimeMs: Date.now() - start,
            }
        }
    }

    /**
     * Multi-item entry point — N item images + 1 person image
     * Flow: MultiItemAnalyzer → ConflictResolver → MultiPassPlanner → sequential passes → Validator
     */
    async executeMultiItem(
        itemImageUrls: string[],
        personImageUrl: string,
        generateImage: (prompt: string, imageUrls: string[]) => Promise<string>,
        options?: { keepSlots?: string[] },
    ): Promise<MultiItemPipelineResult> {
        const start = Date.now()
        const appliedModules: string[] = []

        try {
            // ═══ TẦNG 0: Multi-Item Analyze ═══
            console.log(`[Pipeline] ▶ TẦNG 0 (Multi-Item): Analyzing ${itemImageUrls.length} items`)
            const multiAnalyzer = new MultiItemAnalyzer(this.config.replicateApiKey)
            const analysis = await multiAnalyzer.analyze(itemImageUrls, personImageUrl)

            // Check: Need user input from analyzer?
            if (analysis.needsUserInput && analysis.userQuestions.length > 0) {
                return {
                    image: null,
                    message: analysis.userQuestions[0].text,
                    status: 'need_input',
                    userQuestions: analysis.userQuestions.map(q => ({
                        text: q.text,
                        options: q.options,
                        relatedItemIndexes: [],
                    })),
                    processingTimeMs: Date.now() - start,
                }
            }

            // Check: Feasibility
            if (analysis.outfitPlan.overallFeasibility === 'low') {
                const warnings = analysis.outfitPlan.warnings.join(' ')
                return {
                    image: null,
                    message: warnings || 'Tổ hợp này khó thực hiện. Bạn thử combo khác nhé!',
                    status: 'impossible',
                    processingTimeMs: Date.now() - start,
                }
            }

            // ═══ Conflict Resolution (pure code) ═══
            console.log('[Pipeline] ▶ Conflict Resolution')
            const resolved = resolveConflicts(analysis)

            if (resolved.status === 'need_user_input') {
                return {
                    image: null,
                    message: resolved.userQuestions[0]?.text || 'Mình cần bạn chọn trước khi tiếp tục.',
                    status: 'need_input',
                    userQuestions: resolved.userQuestions,
                    processingTimeMs: Date.now() - start,
                }
            }

            if (resolved.autoResolutions.length > 0) {
                console.log('[Pipeline] Auto-resolved conflicts:', resolved.autoResolutions.join('; '))
            }
            if (resolved.warnings.length > 0) {
                console.log('[Pipeline] ⚠️ Warnings:', resolved.warnings.join('; '))
            }

            // ═══ Multi-Pass Planning ═══
            console.log('[Pipeline] ▶ Multi-Pass Planning')
            const passes = planPasses(resolved.items, resolved.interactions, {
                preserveSlots: options?.keepSlots,
            })

            if (passes.length === 0) {
                return {
                    image: null,
                    message: 'Không còn item nào để thử sau khi xử lý conflict.',
                    status: 'error',
                    processingTimeMs: Date.now() - start,
                }
            }

            // ═══ Sequential Pass Execution ═══
            console.log(`[Pipeline] ▶ Executing ${passes.length} passes sequentially`)
            let currentPersonUrl = personImageUrl
            let lastResult = ''
            let warning: string | undefined
            const passPrompts: string[] = []

            for (const pass of passes) {
                console.log(`[Pipeline] 🔄 Pass ${pass.passNumber}/${passes.length}: ${pass.label}`)
                appliedModules.push(`pass_${pass.passNumber}_${pass.label}`)

                // Build prompt for this pass
                const prompt = assembleMultiItemPass(
                    pass,
                    analysis.items,
                    passes.length,
                )
                passPrompts.push(prompt)

                // Determine person image URL for this pass
                const passPersonUrl = pass.inputSource === 'PREVIOUS_OUTPUT' && lastResult
                    ? lastResult
                    : currentPersonUrl

                // Collect item image URLs for this pass
                const passItemUrls = pass.itemIndexes.map(idx => {
                    return itemImageUrls[idx - 1] // itemIndexes are 1-indexed
                }).filter(Boolean)

                const allUrls = [passPersonUrl, ...passItemUrls]

                // Execute with validation
                const result = await this.executeWithValidation(
                    prompt,
                    allUrls,
                    generateImage,
                    passItemUrls[0] || personImageUrl,
                    passPersonUrl,
                )

                lastResult = result.imageUrl
                if (result.warning) warning = result.warning
            }

            return {
                image: lastResult,
                message: `Đã thử ${resolved.items.length} items! 🎉`,
                status: 'success',
                warning: [
                    warning,
                    ...resolved.warnings,
                    resolved.removedItems.length > 0
                        ? `${resolved.removedItems.length} items bị bỏ do xung đột.`
                        : '',
                ].filter(Boolean).join(' ') || undefined,
                appliedModules,
                promptUsed: passPrompts.join('\n\n--- PASS ---\n\n'),
                passesExecuted: passes.length,
                totalPasses: passes.length,
                conflictsResolved: resolved.autoResolutions.length,
                processingTimeMs: Date.now() - start,
            }

        } catch (error) {
            console.error('[Pipeline] ❌ Multi-item pipeline error:', error)
            return {
                image: null,
                message: 'Có lỗi khi xử lý multi-item. Vui lòng thử lại.',
                status: 'error',
                processingTimeMs: Date.now() - start,
            }
        }
    }

    /**
     * Execute 1 pass với validation + auto-retry (Tầng 2 + 3)
     */
    private async executeWithValidation(
        prompt: string,
        imageUrls: string[],
        generateImage: (prompt: string, imageUrls: string[]) => Promise<string>,
        productImageUrl: string,
        personImageUrl: string,
    ): Promise<{ imageUrl: string; warning?: string; identityVerified?: boolean }> {
        let currentPrompt = prompt
        let lastImageUrl = ''

        for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
            if (attempt > 0) {
                console.log(`[Pipeline] ♻️ Retry ${attempt}/${this.config.maxRetries}`)
            }

            // Generate image
            lastImageUrl = await generateImage(currentPrompt, imageUrls)

            // Validate (nếu enabled)
            if (this.config.enableValidator) {
                console.log('[Pipeline] ▶ TẦNG 3: Validator')
                const validation = await this.validator.validate(
                    personImageUrl,
                    productImageUrl,
                    lastImageUrl,
                )

                if (validation.pass) {
                    console.log(`[Pipeline] ✅ Validation PASS (score: ${validation.overall_score}/10)`)
                } else {
                    // Retry với fix instruction
                    if (attempt < this.config.maxRetries && validation.retry_instruction) {
                        currentPrompt += `\n\nCRITICAL FIX REQUIRED: ${validation.retry_instruction}`
                        if (validation.critical_failure === 'face_changed') {
                            currentPrompt += EMERGENCY_FACE_LOCK
                        }
                        continue // Retry generation
                    }
                }
            }

            // ═══ TẦNG 4: Identity Verification (ported from fitly-source) ═══
            if (this.config.enableIdentityVerification) {
                console.log('[Pipeline] ▶ TẦNG 4: Identity Verification')
                const verifyResult = await this.identityVerifier.verify(
                    personImageUrl,
                    lastImageUrl,
                    'initial',
                )

                if (verifyResult.match) {
                    console.log('[Pipeline] ✅ Identity MATCH — face preserved correctly')
                    return { imageUrl: lastImageUrl, identityVerified: true }
                }

                // Identity MISMATCH — run refinement pass
                console.log('[Pipeline] ⚠️ Identity MISMATCH — starting refinement pass...')
                const clothingUrls = imageUrls.filter(url => url !== personImageUrl)
                const refinement = await this.identityRefiner.refine(
                    lastImageUrl,
                    personImageUrl,
                    clothingUrls,
                )

                if (refinement.success && refinement.refinedImageUrl) {
                    // Verify the refined result
                    const refinedVerify = await this.identityVerifier.verify(
                        personImageUrl,
                        refinement.refinedImageUrl,
                        'refined',
                    )

                    if (refinedVerify.match) {
                        console.log('[Pipeline] ✅ Refined identity MATCH — using corrected image')
                        return { imageUrl: refinement.refinedImageUrl, identityVerified: true }
                    }

                    // Refined still doesn't match — use refined anyway (better than original)
                    console.log('[Pipeline] ⚠️ Refined identity still MISMATCH — using best effort')
                    return {
                        imageUrl: refinement.refinedImageUrl,
                        warning: 'Khuôn mặt có thể chưa chính xác 100%. Thử lại với ảnh rõ mặt hơn nhé!',
                        identityVerified: false,
                    }
                }

                // Refinement failed — return original with warning
                console.log('[Pipeline] ⚠️ Identity refinement failed — returning original result')
                return {
                    imageUrl: lastImageUrl,
                    warning: 'Không thể xác minh khuôn mặt. Kết quả có thể chưa chính xác.',
                    identityVerified: false,
                }
            }

            // No verification — return as-is
            return { imageUrl: lastImageUrl }
        }

        // Tất cả retry fail → trả best effort
        return {
            imageUrl: lastImageUrl,
            warning: 'Kết quả có thể chưa hoàn hảo 100%. Bạn thử lại nhé!',
        }
    }

    /**
     * Thông báo thân thiện khi không thể try-on
     */
    private getFriendlyMessage(analysis: ImageAnalysis): string {
        const person = analysis.image_b_person
        if (person.photo_type === 'face_only') {
            return 'Mình cần ảnh toàn thân để thử đồ cho bạn nhé! Với ảnh này mình có thể thử mũ hoặc kính cho bạn 😊'
        }
        if (analysis.image_a_product.clothing_items.length === 0) {
            return 'Hmm, hình như ảnh này không phải quần áo. Bạn thử chọn lại ảnh sản phẩm nhé!'
        }
        return 'Không thể thử đồ với ảnh này. Bạn thử gửi ảnh rõ hơn nhé!'
    }
}
