/**
 * File: tests/lib/image_utils.mjs
 * Purpose: Shared image encoding and validation utils for try-on tests
 * Layer: Testing Infrastructure
 *
 * Data Contract:
 * - Input: local file paths to PNG/JPG images
 * - Output: base64 data URIs
 */

import { readFileSync, existsSync } from 'node:fs'

/**
 * Convert a local image file to a base64 data URI
 *
 * @param {string} filePath - Absolute path to image
 * @returns {string} data:image/...;base64,... string
 */
export function imageToBase64(filePath) {
    if (!existsSync(filePath)) {
        throw new Error(`Image not found: ${filePath}`)
    }
    const buffer = readFileSync(filePath)
    const ext = filePath.endsWith('.png') ? 'png' : 'jpeg'
    return `data:image/${ext};base64,${buffer.toString('base64')}`
}

/**
 * Check that all required images exist before running tests.
 * Returns array of missing image paths.
 *
 * @param {string[]} paths - Array of absolute image paths
 * @returns {{ missing: string[], found: {path: string, sizeKB: number}[] }}
 */
export function checkImagesExist(paths) {
    const missing = []
    const found = []

    for (const p of paths) {
        if (!existsSync(p)) {
            missing.push(p)
        } else {
            const size = readFileSync(p).length
            found.push({ path: p, sizeKB: Math.round(size / 1024) })
        }
    }

    return { missing, found }
}
