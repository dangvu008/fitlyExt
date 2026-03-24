#!/usr/bin/env node
/**
 * File: tests/run_hardhat_test.mjs
 * Purpose: Focused E2E test for the hardhat model scenario — verifies prompt improvements
 *          for identity preservation, headwear retention, background lock, and ethnicity consistency.
 * Layer: Testing / Integration (E2E)
 *
 * Data Contract:
 * - Input: model_man_hardhat.jpg + clothing images from test_assets
 * - Output: result images saved to tests/visual_results/ + markdown report
 *
 * Usage:
 *   TEST_EMAIL=user@example.com TEST_PASSWORD=pass123 node tests/run_hardhat_test.mjs
 *   # OR
 *   TEST_USER_JWT=eyJhbGci... node tests/run_hardhat_test.mjs
 *
 * Validates: HEADWEAR_FACE_LOCK, BACKGROUND_ABSOLUTE_LOCK, ETHNICITY_PRESERVATION, CORE_IDENTITY
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// ─── Config ──────────────────────────────────────────────────────────

const SUPABASE_URL = 'https://lluidqwmyxuonvmcansp.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxsdWlkcXdteXh1b252bWNhbnNwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njg5ODkxNjMsImV4cCI6MjA4NDU2NTE2M30.mXg9_pJ4igSn4LeVwcvT4tlEMoRFY54nSdNbEnzp734'

const RESULTS_DIR = resolve(__dirname, 'visual_results')
const ASSETS_DIR = resolve(__dirname, 'test_assets')

const DELAY_BETWEEN_TESTS = 15000

// ─── Test Images ─────────────────────────────────────────────────────

const TEST_IMAGES = {
    hardhatModel: {
        path: resolve(ASSETS_DIR, 'models', 'model_man_hardhat.jpg'),
        description: 'Man with hardhat — industrial/factory background, headwear present',
    },
    factoryModel: {
        path: resolve(ASSETS_DIR, 'models', 'model_man_factory.png'),
        description: 'Man in factory — complex industrial background, no headwear',
    },
    whiteShirt: {
        path: resolve(ASSETS_DIR, 'clothing', 'white_dress_shirt_1772789668752.png'),
        description: 'White dress shirt',
    },
    charcoalSuit: {
        path: resolve(ASSETS_DIR, 'clothing', 'charcoal_suit_1772789819933.png'),
        description: 'Charcoal suit jacket',
    },
    graphicHoodie: {
        path: resolve(ASSETS_DIR, 'clothing', 'graphic_hoodie_1772789796283.png'),
        description: 'Graphic hoodie',
    },
    stripedPolo: {
        path: resolve(ASSETS_DIR, 'clothing', 'striped_polo_shirt_1772789701362.png'),
        description: 'Striped polo shirt',
    },
}

// ─── Helpers ─────────────────────────────────────────────────────────

function log(emoji, msg) {
    console.log(`${emoji} [${new Date().toLocaleTimeString()}] ${msg}`)
}

function imageToBase64(filePath) {
    if (!existsSync(filePath)) {
        throw new Error(`Image not found: ${filePath}`)
    }
    const buffer = readFileSync(filePath)
    const ext = filePath.endsWith('.png') ? 'png' : 'jpeg'
    return `data:image/${ext};base64,${buffer.toString('base64')}`
}

async function sleep(ms) {
    return new Promise(r => setTimeout(r, ms))
}

function decodeJwtPayload(token) {
    try {
        const parts = token.split('.')
        if (parts.length !== 3) return null
        return JSON.parse(Buffer.from(parts[1], 'base64').toString())
    } catch {
        return null
    }
}

// ─── Authentication ──────────────────────────────────────────────────

async function getAuthToken() {
    if (process.env.TEST_USER_JWT) {
        const token = process.env.TEST_USER_JWT
        const payload = decodeJwtPayload(token)
        if (payload) {
            const ttl = (payload.exp || 0) - Math.floor(Date.now() / 1000)
            log('🔑', `Using env JWT (TTL: ${ttl}s, user: ${payload.sub?.substring(0, 8)}...)`)
            if (ttl <= 0) log('⚠️', 'WARNING: JWT is expired!')
        }
        return token
    }

    const email = process.env.TEST_EMAIL
    const password = process.env.TEST_PASSWORD
    if (email && password) {
        log('🔐', `Signing in with email: ${email}`)
        const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY },
            body: JSON.stringify({ email, password }),
        })

        if (!response.ok) {
            const errText = await response.text()
            throw new Error(`Auth failed (${response.status}): ${errText}`)
        }

        const data = await response.json()
        log('✅', `Signed in! Token TTL: ${(data.expires_at || 0) - Math.floor(Date.now() / 1000)}s`)
        return data.access_token
    }

    throw new Error(
        'No auth credentials. Set TEST_USER_JWT or TEST_EMAIL + TEST_PASSWORD env vars.'
    )
}

// ─── API Call ────────────────────────────────────────────────────────

async function callProcessTryon(token, payload) {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/process-tryon`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'X-User-Token': token,
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
        },
        body: JSON.stringify(payload),
    })

    const body = await response.json()
    return { status: response.status, body }
}

async function downloadImage(url, outputPath) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Failed to download: ${url}`)
    const buffer = Buffer.from(await response.arrayBuffer())
    writeFileSync(outputPath, buffer)
    log('💾', `Saved: ${basename(outputPath)} (${Math.round(buffer.length / 1024)}KB)`)
}

// ─── Test Cases: HARDHAT SCENARIOS ───────────────────────────────────
//
// These test cases specifically validate the prompt improvements:
//   1. HEADWEAR_FACE_LOCK — face should NOT change when headwear is present
//   2. BACKGROUND_ABSOLUTE_LOCK — industrial bg should NOT change to studio
//   3. ETHNICITY_PRESERVATION — man's ethnicity should stay the same
//   4. CORE_IDENTITY — overall person identity must be preserved

const TEST_CASES = [
    {
        id: 'hardhat_01_single_top',
        name: 'Hardhat Case 1: Single Top — White Dress Shirt',
        description: 'Man with hardhat + white dress shirt. Tests: headwear face lock + background lock.',
        model: 'hardhatModel',
        clothing: [
            { imageKey: 'whiteShirt', category: 'top', name: 'White Dress Shirt', is_primary: true, sub_category: 'dress-shirt' },
        ],
        quality: 'standard',
        expectedPromptBlocks: ['CORE_IDENTITY', 'HEADWEAR_FACE_LOCK', 'BACKGROUND_ABSOLUTE_LOCK', 'ETHNICITY_PRESERVATION'],
        visualChecks: [
            'Face is the SAME person (eye shape, nose, jaw unchanged)',
            'Hardhat is still present and unchanged',
            'Background is industrial/factory, NOT a studio',
            'Ethnicity has NOT changed',
            'White dress shirt is correctly applied',
        ],
    },
    {
        id: 'hardhat_02_polo',
        name: 'Hardhat Case 2: Single Top — Striped Polo',
        description: 'Man with hardhat + striped polo. Tests: pattern preservation + identity lock.',
        model: 'hardhatModel',
        clothing: [
            { imageKey: 'stripedPolo', category: 'top', name: 'Striped Polo Shirt', is_primary: true, sub_category: 'polo' },
        ],
        quality: 'standard',
        expectedPromptBlocks: ['CORE_IDENTITY', 'HEADWEAR_FACE_LOCK', 'BACKGROUND_ABSOLUTE_LOCK'],
        visualChecks: [
            'Face is the SAME person',
            'Hardhat remains',
            'Striped polo pattern is accurate (not blurred or wrong)',
            'Background unchanged',
        ],
    },
    {
        id: 'hardhat_03_hoodie',
        name: 'Hardhat Case 3: Casual — Graphic Hoodie',
        description: 'Man with hardhat + graphic hoodie. Tests: hoodie-headwear coexistence.',
        model: 'hardhatModel',
        clothing: [
            { imageKey: 'graphicHoodie', category: 'top', name: 'Graphic Hoodie', is_primary: true, sub_category: 'hoodie' },
        ],
        quality: 'standard',
        expectedPromptBlocks: ['CORE_IDENTITY', 'HEADWEAR_FACE_LOCK', 'CORE_GARMENT_FIDELITY'],
        visualChecks: [
            'Face preserved',
            'Hardhat on top of hoodie (not hidden under hood)',
            'Graphic on hoodie is visible and accurate',
            'Background industrial',
        ],
    },
    {
        id: 'factory_04_suit_no_headwear',
        name: 'Factory Case 4: Suit — No Headwear (Control)',
        description: 'Factory model WITHOUT hardhat + charcoal suit. Control test — HEADWEAR_FACE_LOCK should NOT activate.',
        model: 'factoryModel',
        clothing: [
            { imageKey: 'charcoalSuit', category: 'top', name: 'Charcoal Suit', is_primary: true, sub_category: 'blazer' },
        ],
        quality: 'standard',
        expectedPromptBlocks: ['CORE_IDENTITY', 'BACKGROUND_ABSOLUTE_LOCK', 'ETHNICITY_PRESERVATION'],
        visualChecks: [
            'Face preserved',
            'NO headwear should appear',
            'Background is factory, NOT studio',
            'Charcoal suit applied correctly',
        ],
    },
]

// ─── Main ────────────────────────────────────────────────────────────

async function main() {
    console.log('\n╔══════════════════════════════════════════════════════════╗')
    console.log('║  🧪 Hardhat Model — Prompt Improvement Verification     ║')
    console.log('║  Tests: FACE_LOCK, BG_LOCK, ETHNICITY, IDENTITY         ║')
    console.log('╚══════════════════════════════════════════════════════════╝\n')

    if (!existsSync(RESULTS_DIR)) mkdirSync(RESULTS_DIR, { recursive: true })

    // Step 1: Verify images
    log('📸', 'Checking test images...')
    for (const [key, img] of Object.entries(TEST_IMAGES)) {
        if (!existsSync(img.path)) {
            log('❌', `Missing image: ${key} → ${img.path}`)
            process.exit(1)
        }
        const size = readFileSync(img.path).length
        log('✅', `${key}: ${Math.round(size / 1024)}KB — ${img.description}`)
    }

    // Step 2: Auth
    log('🔐', 'Authenticating...')
    let token
    try {
        token = await getAuthToken()
    } catch (err) {
        log('❌', `Auth failed: ${err.message}`)
        process.exit(1)
    }

    // Step 3: Run tests
    const results = []
    for (let i = 0; i < TEST_CASES.length; i++) {
        const tc = TEST_CASES[i]
        console.log(`\n${'─'.repeat(60)}`)
        log('🧪', `[${i + 1}/${TEST_CASES.length}] ${tc.name}`)
        log('📝', tc.description)
        log('🎯', `Expected prompt blocks: ${tc.expectedPromptBlocks.join(', ')}`)

        // Encode model
        const modelImg = TEST_IMAGES[tc.model]
        const modelBase64 = imageToBase64(modelImg.path)
        log('🖼️', `Model encoded: ${Math.round(modelBase64.length / 1024)}KB`)

        // Encode clothing
        const clothingPayload = tc.clothing.map(item => {
            const imgData = TEST_IMAGES[item.imageKey]
            const base64 = imageToBase64(imgData.path)
            log('👕', `Encoded ${item.name}: ${Math.round(base64.length / 1024)}KB`)
            return {
                image: base64,
                category: item.category,
                name: item.name,
                is_primary: item.is_primary,
                sub_category: item.sub_category,
            }
        })

        const payload = {
            model_image: modelBase64,
            clothing_images: clothingPayload,
            quality: tc.quality,
        }

        const startTime = Date.now()
        log('🚀', 'Calling process-tryon edge function...')

        try {
            const { status, body } = await callProcessTryon(token, payload)
            const elapsed = Date.now() - startTime

            if (status === 200 && body.result_image_url) {
                log('✅', `SUCCESS! Processing time: ${body.processing_time_ms || elapsed}ms`)
                log('💎', `Gems used: ${body.gems_used}, remaining: ${body.gems_remaining}`)
                if (body.pipeline_modules) {
                    log('🧠', `Pipeline modules: ${body.pipeline_modules.join(', ')}`)
                }
                if (body.prompt_blocks_applied) {
                    log('📋', `Prompt blocks applied: ${body.prompt_blocks_applied.join(', ')}`)
                }
                if (body.warning) {
                    log('⚠️', `Warning: ${body.warning}`)
                }

                // Download result
                const resultPath = resolve(RESULTS_DIR, `${tc.id}_result.jpg`)
                await downloadImage(body.result_image_url, resultPath)

                // Save model image for report
                const modelCopyPath = resolve(RESULTS_DIR, `${tc.id}_model.jpg`)
                if (!existsSync(modelCopyPath)) {
                    writeFileSync(modelCopyPath, readFileSync(modelImg.path))
                }

                // Save clothing images for report
                tc.clothing.forEach((item, idx) => {
                    const clothingCopyPath = resolve(RESULTS_DIR, `${tc.id}_clothing_${idx}.png`)
                    writeFileSync(clothingCopyPath, readFileSync(TEST_IMAGES[item.imageKey].path))
                })

                results.push({
                    ...tc,
                    success: true,
                    status,
                    processingTimeMs: body.processing_time_ms || elapsed,
                    gemsUsed: body.gems_used,
                    gemsRemaining: body.gems_remaining,
                    resultImageUrl: body.result_image_url,
                    resultLocalPath: resultPath,
                    pipelineModules: body.pipeline_modules,
                    promptBlocksApplied: body.prompt_blocks_applied,
                    warning: body.warning,
                })
            } else {
                log('❌', `FAILED! Status: ${status}`)
                log('📋', `Error: ${JSON.stringify(body, null, 2)}`)
                results.push({
                    ...tc,
                    success: false,
                    status,
                    error: body.error || body.message || JSON.stringify(body),
                    processingTimeMs: elapsed,
                })
            }
        } catch (err) {
            const elapsed = Date.now() - startTime
            log('❌', `ERROR: ${err.message}`)
            results.push({
                ...tc,
                success: false,
                status: 0,
                error: err.message,
                processingTimeMs: elapsed,
            })
        }

        if (i < TEST_CASES.length - 1) {
            log('⏳', `Waiting ${DELAY_BETWEEN_TESTS / 1000}s before next test...`)
            await sleep(DELAY_BETWEEN_TESTS)
        }
    }

    // Step 4: Generate report
    console.log(`\n${'═'.repeat(60)}`)
    generateReport(results)

    const passed = results.filter(r => r.success).length
    const failed = results.filter(r => !r.success).length
    console.log('\n╔══════════════════════════════════════════════════════════╗')
    console.log(`║  Results: ${passed} passed, ${failed} failed                              ║`)
    console.log('╚══════════════════════════════════════════════════════════╝\n')

    if (failed > 0) {
        log('⚠️', 'Some tests failed. Check the report for details.')
        process.exit(1)
    }
}

// ─── Report Generator ────────────────────────────────────────────────

function generateReport(results) {
    const reportPath = resolve(RESULTS_DIR, 'hardhat_test_report.md')

    let md = `# 🧪 Hardhat Model — Prompt Improvement Verification Report\n\n`
    md += `**Purpose:** Verify that prompt improvements (HEADWEAR_FACE_LOCK, BACKGROUND_ABSOLUTE_LOCK, ETHNICITY_PRESERVATION) work correctly.\n\n`
    md += `**Generated:** ${new Date().toISOString()}\n`
    md += `**Total Tests:** ${results.length}\n`
    md += `**Passed:** ${results.filter(r => r.success).length}\n`
    md += `**Failed:** ${results.filter(r => !r.success).length}\n\n`
    md += `---\n\n`

    for (const r of results) {
        md += `## ${r.success ? '✅' : '❌'} ${r.name}\n\n`
        md += `**Description:** ${r.description}\n`
        md += `**Status:** ${r.success ? 'SUCCESS' : 'FAILED'}\n`
        md += `**Processing Time:** ${r.processingTimeMs}ms\n`

        if (r.success) {
            md += `**Gems Used:** ${r.gemsUsed}\n`
            if (r.pipelineModules) md += `**Pipeline Modules:** ${r.pipelineModules.join(', ')}\n`
            if (r.promptBlocksApplied) md += `**Prompt Blocks Applied:** ${r.promptBlocksApplied.join(', ')}\n`
            if (r.warning) md += `\n> ⚠️ **Warning:** ${r.warning}\n`

            md += `\n### Before / After\n\n`
            md += `| Model (Input) | Result (Output) |\n`
            md += `|---|---|\n`
            md += `| ![Model](${r.id}_model.jpg) | ![Result](${r.id}_result.jpg) |\n\n`

            md += `**Clothing Applied:**\n\n`
            r.clothing.forEach((item, idx) => {
                md += `![${item.name}](${r.id}_clothing_${idx}.png)\n\n`
            })

            md += `### Visual Verification Checklist\n\n`
            md += `**Expected Prompt Blocks:** ${r.expectedPromptBlocks.join(', ')}\n\n`
            r.visualChecks.forEach(check => {
                md += `- [ ] ${check}\n`
            })
        } else {
            md += `**Error:** ${r.error}\n`
        }

        md += `\n---\n\n`
    }

    md += `## Summary: What to Look For\n\n`
    md += `1. **Face Identity**: The man's face MUST be the same in all results. Look at eye shape, nose, jaw.\n`
    md += `2. **Hardhat**: Should still be on his head in cases 1-3 (NOT in case 4 control).\n`
    md += `3. **Background**: Should be industrial/factory, NOT a clean studio.\n`
    md += `4. **Ethnicity**: Must NOT change.\n`
    md += `5. **Clothing**: Correctly applied with accurate colors and patterns.\n`

    writeFileSync(reportPath, md)
    log('📄', `Report saved: ${reportPath}`)
}

// ─── Entry Point ─────────────────────────────────────────────────────

main().catch(err => {
    log('💥', `Unhandled error: ${err.message}`)
    console.error(err)
    process.exit(1)
})
