#!/usr/bin/env node
/**
 * File: tests/run_advanced_visual_tests.mjs
 * Purpose: E2E visual test for process-tryon edge function focusing on diverse scenarios and multi-item mix-and-match.
 * Layer: Testing / Integration (E2E)
 *
 * Data Contract:
 * - Input: model images (PNG) + clothing images (PNG) from artifacts
 * - Output: result images saved to tests/visual_results/ + markdown report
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
const ARTIFACTS_DIR = process.env.ADVANCED_TEST_ARTIFACTS_DIR
    ? resolve(process.env.ADVANCED_TEST_ARTIFACTS_DIR)
    : resolve(__dirname, 'test_assets')

const DELAY_BETWEEN_TESTS = 15000

// ─── Test Images Config ──────────────────────────────────────────────

const TEST_IMAGES = {
    asianWoman: {
        path: resolve(ARTIFACTS_DIR, 'asian_woman_model_1772707504613.png'),
        description: 'Asian woman model',
    },
    blackMan: {
        path: resolve(ARTIFACTS_DIR, 'black_man_model_1772707520925.png'),
        description: 'Black man model',
    },
    whiteTshirt: {
        path: resolve(ARTIFACTS_DIR, 'white_tshirt_1772707562068.png'),
        description: 'White basic t-shirt',
    },
    redSweater: {
        path: resolve(ARTIFACTS_DIR, 'red_knit_sweater_1772707630840.png'),
        description: 'Red cable knit sweater',
    },
    blueJeans: {
        path: resolve(ARTIFACTS_DIR, 'blue_jeans_1772707613350.png'),
        description: 'Blue denim jeans',
    },
    floralDress: {
        path: resolve(ARTIFACTS_DIR, 'floral_dress_1772707580398.png'),
        description: 'Floral dress',
    },
    leatherJacket: {
        path: resolve(ARTIFACTS_DIR, 'leather_jacket_1772707597899.png'),
        description: 'Leather jacket',
    }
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
        }
        return token
    }

    const email = process.env.TEST_EMAIL
    const password = process.env.TEST_PASSWORD
    if (email && password) {
        log('🔐', `Signing in with email: ${email}`)
        const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': SUPABASE_ANON_KEY,
            },
            body: JSON.stringify({ email, password }),
        })

        if (!response.ok) {
            const errText = await response.text()
            throw new Error(`Auth failed (${response.status}): ${errText}`)
        }

        const data = await response.json()
        const token = data.access_token
        const ttl = (data.expires_at || 0) - Math.floor(Date.now() / 1000)
        log('✅', `Signed in! Token TTL: ${ttl}s, user: ${data.user?.id?.substring(0, 8)}...`)
        return token
    }

    throw new Error(
        'No auth credentials. Set either TEST_USER_JWT or TEST_EMAIL + TEST_PASSWORD env vars.'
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

// ─── Test Cases ──────────────────────────────────────────────────────

const TEST_CASES = [
    {
        id: 'adv1_asian_woman_dress',
        name: 'Case 1: Asian Woman + Floral Dress (Single Item, Full Body)',
        description: 'Testing how the prompt handles a full body dress on a female model.',
        model: 'asianWoman',
        clothing: [
            { imageKey: 'floralDress', category: 'dresses', name: 'Floral Dress', is_primary: true, sub_category: 'maxi-dress' },
        ],
        quality: 'standard',
    },
    {
        id: 'adv2_black_man_tshirt_jeans',
        name: 'Case 2: Black Man + T-Shirt + Jeans (Two Items)',
        description: 'Testing multiple item coordination natively.',
        model: 'blackMan',
        clothing: [
            { imageKey: 'whiteTshirt', category: 'top', name: 'White T-Shirt', is_primary: true, sub_category: 't-shirt' },
            { imageKey: 'blueJeans', category: 'bottom', name: 'Blue Denim Jeans', is_primary: false, sub_category: 'straight-jeans' },
        ],
        quality: 'standard',
    },
    {
        id: 'adv3_asian_woman_mix_3_items',
        name: 'Case 3: Asian Woman + T-Shirt + Jeans + Leather Jacket (Three Items)',
        description: 'Testing complex layering and mixing of 3 different clothing items.',
        model: 'asianWoman',
        clothing: [
            { imageKey: 'whiteTshirt', category: 'top', name: 'White T-Shirt', is_primary: false, sub_category: 't-shirt' },
            { imageKey: 'blueJeans', category: 'bottom', name: 'Blue Denim Jeans', is_primary: false, sub_category: 'straight-jeans' },
            { imageKey: 'leatherJacket', category: 'outerwear', name: 'Leather Jacket', is_primary: true, sub_category: 'jacket' },
        ],
        quality: 'standard',
    },
    {
        id: 'adv4_black_man_sweater_jacket',
        name: 'Case 4: Black Man + Sweater + Leather Jacket (Layering without bottom)',
        description: 'Testing layering multiple tops/outerwear while letting the AI infer the bottom.',
        model: 'blackMan',
        clothing: [
            { imageKey: 'redSweater', category: 'top', name: 'Red Knit Sweater', is_primary: false, sub_category: 'sweater' },
            { imageKey: 'leatherJacket', category: 'outerwear', name: 'Leather Jacket', is_primary: true, sub_category: 'jacket' },
        ],
        quality: 'standard',
    }
]

// ─── Main ────────────────────────────────────────────────────────────

async function main() {
    console.log('\n╔══════════════════════════════════════════════════╗')
    console.log('║  🧪 Advanced Virtual Try-On Visual Test Suite    ║')
    console.log('╚══════════════════════════════════════════════════╝\n')

    if (!existsSync(RESULTS_DIR)) {
        mkdirSync(RESULTS_DIR, { recursive: true })
    }

    log('📸', 'Checking test images...')
    for (const [key, img] of Object.entries(TEST_IMAGES)) {
        if (!existsSync(img.path)) {
            log('❌', `Missing image: ${key} → ${img.path}`)
            process.exit(1)
        }
        const size = readFileSync(img.path).length
        log('✅', `${key}: ${Math.round(size / 1024)}KB`)
    }

    log('🔐', 'Authenticating...')
    let token
    try {
        token = await getAuthToken()
    } catch (err) {
        log('❌', `Auth failed: ${err.message}`)
        process.exit(1)
    }

    const results = []

    // Cache model base64s to avoid reading multiple times
    const modelBase64Cache = {}

    for (let i = 0; i < TEST_CASES.length; i++) {
        const tc = TEST_CASES[i]
        console.log(`\n${'─'.repeat(60)}`)
        log('🧪', `[${i + 1}/${TEST_CASES.length}] ${tc.name}`)
        log('📝', tc.description)

        if (!modelBase64Cache[tc.model]) {
            modelBase64Cache[tc.model] = imageToBase64(TEST_IMAGES[tc.model].path)
        }
        const modelBase64 = modelBase64Cache[tc.model]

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
                transfer_mode: item.transfer_mode,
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

                const resultPath = resolve(RESULTS_DIR, `${tc.id}_result.jpg`)
                await downloadImage(body.result_image_url, resultPath)

                const modelCopyPath = resolve(RESULTS_DIR, `${tc.id}_model.png`)
                if (!existsSync(modelCopyPath)) {
                    writeFileSync(modelCopyPath, readFileSync(TEST_IMAGES[tc.model].path))
                }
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
            log('⏳', `Waiting ${DELAY_BETWEEN_TESTS / 1000}s before next test (rate limit protection)...`)
            await sleep(DELAY_BETWEEN_TESTS)
        }
    }

    console.log(`\n${'═'.repeat(60)}`)
    generateReport(results)

    const passed = results.filter(r => r.success).length
    const failed = results.filter(r => !r.success).length
    console.log('\n╔══════════════════════════════════════════════════╗')
    console.log(`║  Results: ${passed} passed, ${failed} failed                      ║`)
    console.log('╚══════════════════════════════════════════════════╝\n')

    if (failed > 0) {
        log('⚠️', 'Some tests failed. Check the report for details.')
        process.exit(1)
    }
}

function generateReport(results) {
    const reportPath = resolve(RESULTS_DIR, 'advanced_visual_test_report.md')

    let md = `# 🧪 Advanced Virtual Try-On Visual Test Report\n\n`
    md += `**Generated:** ${new Date().toISOString()}\n`
    md += `**Total Tests:** ${results.length}\n`
    md += `**Passed:** ${results.filter(r => r.success).length}\n`
    md += `**Failed:** ${results.filter(r => !r.success).length}\n\n`
    md += `---\n\n`

    for (const r of results) {
        md += `## ${r.success ? '✅' : '❌'} ${r.name}\n\n`
        md += `**Description:** ${r.description}\n`
        md += `**Quality:** ${r.quality}\n`
        md += `**Status:** ${r.success ? 'SUCCESS' : 'FAILED'}\n`
        md += `**Processing Time:** ${r.processingTimeMs}ms\n`

        if (r.success) {
            md += `**Gems Used:** ${r.gemsUsed}\n`
            if (r.pipelineModules) md += `**Pipeline Modules:** ${r.pipelineModules.join(', ')}\n`
            if (r.warning) md += `\n> ⚠️ **Warning:** ${r.warning}\n`

            md += `\n### Before / After\n\n`
            md += `| Input Model | Result Image |\n`
            md += `|-------|--------|\n`
            md += `| ![Model](${r.id}_model.png) | ![Result](${r.id}_result.jpg) |\n`

            md += `\n**Clothing Items:**\n\n`
            r.clothing.forEach((item, idx) => {
                md += `| ![${item.name}](${r.id}_clothing_${idx}.png) |\n`
            })
        } else {
            md += `**Error:** ${r.error}\n`
        }
        md += `\n---\n\n`
    }

    writeFileSync(reportPath, md)
    log('📄', `Report saved: ${reportPath}`)
}

main().catch(err => {
    log('💥', `Unhandled error: ${err.message}`)
    console.error(err)
    process.exit(1)
})
