#!/usr/bin/env node
/**
 * File: tests/direct_gemini_tryon.mjs
 * Purpose: Call Gemini API directly for virtual try-on test (bypass Edge Function)
 * Usage: GEMINI_API_KEY=xxx node tests/direct_gemini_tryon.mjs <person_image> <clothing_image>
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname, extname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// ─── Config ──────────────────────────────────────────────────────────
const GEMINI_API_KEY = process.env.GEMINI_API_KEY
if (!GEMINI_API_KEY) {
    console.error('❌ Set GEMINI_API_KEY env var')
    process.exit(1)
}

const MODEL = 'gemini-2.0-flash-exp'
const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_API_KEY}`

// ─── Args ────────────────────────────────────────────────────────────
const args = process.argv.slice(2)
if (args.length < 2) {
    console.log(`
Usage: GEMINI_API_KEY=xxx node tests/direct_gemini_tryon.mjs <person_image> <clothing_image>

Example:
  GEMINI_API_KEY=AIzaSy... node tests/direct_gemini_tryon.mjs \\
    tests/test_assets/models/model_man_factory.png \\
    tests/test_assets/clothing/charcoal_suit_1772789819933.png
`)
    process.exit(1)
}

const personImagePath = resolve(process.cwd(), args[0])
const clothingImagePath = resolve(process.cwd(), args[1])

// ─── Helper ──────────────────────────────────────────────────────────
function imageToBase64(filePath) {
    const buffer = readFileSync(filePath)
    return buffer.toString('base64')
}

function getMimeType(filePath) {
    const ext = extname(filePath).toLowerCase()
    const map = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }
    return map[ext] || 'image/jpeg'
}

function log(emoji, msg) {
    console.log(`${emoji} [${new Date().toLocaleTimeString()}] ${msg}`)
}

// ─── Prompt ──────────────────────────────────────────────────────────
const TRYON_PROMPT = `You are a photo editor. You receive two images:
- Image 1 (FIRST image): A real person's photo — THIS IS YOUR CANVAS. Do NOT change this person.
- Image 2 (SECOND image): A clothing product image — THIS IS YOUR REFERENCE for the new garment only.

TASK: Edit Image 1. Erase the person's current clothing. Paint the garment from Image 2 onto them.
The output = Image 1's exact photo with ONLY the clothing changed.

RULES (in priority order):
1. FACE & IDENTITY: The output person's face, hair, skin tone, body, and pose = Image 1. Pixel-identical. Non-negotiable. Ethnicity must NOT change.
2. BACKGROUND: Image 1's background preserved pixel-for-pixel. Zero changes.
3. CLOTHING SOURCE: Extract ONLY the garment from Image 2. If Image 2 has a model wearing it — that model is INVISIBLE. Only the clothing matters.
4. FABRIC FIDELITY: Copy the EXACT fabric texture from Image 2. Do NOT substitute materials.
5. PHYSICAL REALISM: Clothing follows the person's body contours naturally.

FORBIDDEN:
• DO NOT copy Image 2's background, model, or pose into the output.
• DO NOT generate a "new photo" — you are EDITING Image 1.
• DO NOT output the person in their original clothing unchanged.
• DO NOT blend features from both images' people.
• DO NOT transfer Image 2's model's accessories (sunglasses, hat, bag) unless specifically requested.

Output a single photorealistic image.`

// ─── Main ────────────────────────────────────────────────────────────
async function main() {
    log('🚀', 'Fitly Direct Gemini Try-On Test')
    log('📸', `Person: ${basename(personImagePath)}`)
    log('👔', `Clothing: ${basename(clothingImagePath)}`)

    // Validate files
    if (!existsSync(personImagePath)) { log('❌', `Person image not found: ${personImagePath}`); process.exit(1) }
    if (!existsSync(clothingImagePath)) { log('❌', `Clothing image not found: ${clothingImagePath}`); process.exit(1) }

    // Encode images
    const clothingBase64 = imageToBase64(clothingImagePath)
    const personBase64 = imageToBase64(personImagePath)
    log('📦', `Clothing encoded: ${Math.round(clothingBase64.length / 1024)}KB`)
    log('📦', `Person encoded: ${Math.round(personBase64.length / 1024)}KB`)

    // Build Gemini API request
    // ⚠️ Image order matters: Person (canvas) FIRST, Clothing (reference) SECOND
    const requestBody = {
        contents: [{
            parts: [
                { text: TRYON_PROMPT },
                {
                    inlineData: {
                        mimeType: getMimeType(personImagePath),
                        data: personBase64
                    }
                },
                {
                    inlineData: {
                        mimeType: getMimeType(clothingImagePath),
                        data: clothingBase64
                    }
                }
            ]
        }],
        generationConfig: {
            temperature: 0.4,
            responseModalities: ["TEXT", "IMAGE"],
        }
    }

    log('🔄', `Calling Gemini API (${MODEL})...`)
    const startTime = Date.now()

    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody),
        })

        const elapsed = Date.now() - startTime
        log('⏱️', `API response in ${elapsed}ms (status: ${response.status})`)

        if (!response.ok) {
            const errorText = await response.text()
            log('❌', `API Error: ${errorText}`)
            process.exit(1)
        }

        const result = await response.json()

        // Extract result image
        const outputDir = resolve(__dirname, 'visual_results')
        if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true })

        let resultSaved = false
        let textResponse = ''
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

        if (result.candidates && result.candidates[0]) {
            const parts = result.candidates[0].content?.parts || []
            for (const part of parts) {
                if (part.inlineData) {
                    // Save image
                    const ext = part.inlineData.mimeType?.includes('png') ? 'png' : 'jpg'
                    const outputPath = resolve(outputDir, `direct_tryon_${timestamp}.${ext}`)
                    const imgBuffer = Buffer.from(part.inlineData.data, 'base64')
                    writeFileSync(outputPath, imgBuffer)
                    log('✅', `Result saved: ${outputPath} (${Math.round(imgBuffer.length / 1024)}KB)`)
                    resultSaved = true
                }
                if (part.text) {
                    textResponse += part.text + '\n'
                }
            }
        }

        if (textResponse) {
            log('💬', `Gemini text response:\n${textResponse}`)
        }

        if (!resultSaved) {
            log('⚠️', 'No image in response. Full response:')
            console.log(JSON.stringify(result, null, 2))
        }

        // Summary
        console.log('\n' + '═'.repeat(60))
        log('📊', 'TEST SUMMARY')
        console.log(`  Person:    ${basename(personImagePath)}`)
        console.log(`  Clothing:  ${basename(clothingImagePath)}`)
        console.log(`  Model:     ${MODEL}`)
        console.log(`  Time:      ${elapsed}ms`)
        console.log(`  Result:    ${resultSaved ? '✅ Image generated' : '❌ No image'}`)
        console.log('═'.repeat(60))

    } catch (err) {
        log('💥', `Error: ${err.message}`)
        console.error(err)
        process.exit(1)
    }
}

main()
