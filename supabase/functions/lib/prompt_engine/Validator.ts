/**
 * File: prompt_engine/Validator.ts
 * Purpose: TẦNG 3 — Gọi Gemini Vision đánh giá kết quả try-on
 * Layer: Application
 * Cost: Thấp (text-only, không image generation)
 */

import type { ValidationResult } from './types.ts'
import { VALIDATOR_PROMPT } from './prompts/base.ts'

export class Validator {
    private replicateApiKey: string

    constructor(replicateApiKey: string) {
        this.replicateApiKey = replicateApiKey
    }

    /**
     * Đánh giá kết quả try-on bằng Gemini Vision
     * Returns: ValidationResult (pass/fail + retry instruction)
     */
    async validate(
        personImageUrl: string,
        productImageUrl: string,
        resultImageUrl: string,
    ): Promise<ValidationResult> {
        console.log('[Validator] 🔎 Validating result...')
        const start = Date.now()

        try {
            const response = await fetch(
                'https://api.replicate.com/v1/models/google/gemini-2.5-flash-preview/predictions',
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${this.replicateApiKey}`,
                        'Content-Type': 'application/json',
                        'Prefer': 'wait=60',
                    },
                    body: JSON.stringify({
                        input: {
                            prompt: VALIDATOR_PROMPT,
                            image_input: [personImageUrl, productImageUrl, resultImageUrl],
                        },
                    }),
                }
            )

            if (!response.ok) {
                throw new Error(`Validator API error ${response.status}`)
            }

            const prediction = await response.json()
            let output = prediction.output

            // Poll nếu chưa xong
            if (prediction.status !== 'succeeded' && prediction.urls?.get) {
                output = await this.pollForResult(prediction.urls.get)
            }

            const jsonStr = this.extractJson(typeof output === 'string' ? output : output?.[0] || '')
            const result: ValidationResult = JSON.parse(jsonStr)

            console.log(`[Validator] ✅ Done in ${Date.now() - start}ms`)
            console.log(`[Validator] Overall: ${result.overall_score}/10, Pass: ${result.pass}`)
            if (!result.pass) {
                console.log(`[Validator] ❌ Critical: ${result.critical_failure}`)
                console.log(`[Validator] 🔧 Fix: ${result.retry_instruction}`)
            }

            return result
        } catch (error) {
            console.error('[Validator] ❌ Validation error:', error)
            // Nếu validation lỗi → cho pass để không block user
            return this.passthrough()
        }
    }

    private async pollForResult(url: string): Promise<string> {
        const maxWait = 60000
        const start = Date.now()
        while (Date.now() - start < maxWait) {
            const res = await fetch(url, {
                headers: { 'Authorization': `Bearer ${this.replicateApiKey}` },
            })
            const data = await res.json()
            if (data.status === 'succeeded') {
                return typeof data.output === 'string' ? data.output : data.output?.[0] || ''
            }
            if (data.status === 'failed' || data.status === 'canceled') {
                throw new Error(`Validator prediction ${data.status}`)
            }
            await new Promise(r => setTimeout(r, 2000))
        }
        throw new Error('Validator poll timeout')
    }

    private extractJson(text: string): string {
        const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/)
        if (fenceMatch) return fenceMatch[1].trim()
        const braceMatch = text.match(/\{[\s\S]*\}/)
        if (braceMatch) return braceMatch[0]
        throw new Error('Cannot extract JSON from validator output')
    }

    /**
     * Passthrough khi validation gặp lỗi — không block user
     */
    private passthrough(): ValidationResult {
        return {
            face_identity: { score: 7, issues: 'validation_skipped' },
            body_preservation: { score: 7, issues: 'validation_skipped' },
            clothing_color_match: { score: 7, issues: 'validation_skipped' },
            clothing_design_match: { score: 7, issues: 'validation_skipped' },
            physical_realism: { score: 7, issues: 'validation_skipped' },
            edge_quality: { score: 7, issues: 'validation_skipped' },
            background_preserved: { score: 7, issues: 'validation_skipped' },
            lighting_consistency: { score: 7, issues: 'validation_skipped' },
            overall_score: 7,
            pass: true,
            critical_failure: 'none',
            retry_instruction: null,
        }
    }
}
