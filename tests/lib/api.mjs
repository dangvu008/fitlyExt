/**
 * File: tests/lib/api.mjs
 * Purpose: Shared API call helpers for process-tryon Edge Function
 * Layer: Testing Infrastructure
 *
 * Data Contract:
 * - Input: auth token + JSON payload (model_image, clothing_images, quality)
 * - Output: { status, body } from Edge Function response
 */

import { writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.mjs'

/**
 * Call the process-tryon Edge Function
 *
 * @param {string} token - User JWT token
 * @param {object} payload - { model_image, clothing_images, quality }
 * @returns {Promise<{status: number, body: object}>}
 */
export async function callProcessTryon(token, payload) {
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

/**
 * Download image from URL and save to local file
 *
 * @param {string} url - Image URL
 * @param {string} outputPath - Local file path to save
 * @param {Function} log - Logger function
 */
export async function downloadImage(url, outputPath, log) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Failed to download: ${url}`)
    const buffer = Buffer.from(await response.arrayBuffer())
    writeFileSync(outputPath, buffer)
    log('💾', `Saved: ${basename(outputPath)} (${Math.round(buffer.length / 1024)}KB)`)
}
