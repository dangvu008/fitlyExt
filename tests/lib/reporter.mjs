/**
 * File: tests/lib/reporter.mjs
 * Purpose: Generate markdown reports from try-on test results
 * Layer: Testing Infrastructure
 *
 * Data Contract:
 * - Input: array of test result objects
 * - Output: markdown report file saved to disk
 */

import { writeFileSync, existsSync, readFileSync } from 'node:fs'
import { resolve, basename, relative } from 'node:path'
import { RESULTS_DIR } from './config.mjs'

/**
 * Generate a unified markdown test report
 *
 * @param {object[]} results - Array of test results
 * @param {object} options
 * @param {string} options.title - Report title
 * @param {string} options.suiteName - Suite name
 * @param {string} [options.outputDir] - Override results dir
 * @returns {string} Path to saved report
 */
export function generateReport(results, options = {}) {
    const {
        title = '🧪 Virtual Try-On Test Report',
        suiteName = 'all',
        outputDir = RESULTS_DIR,
    } = options

    const reportPath = resolve(outputDir, `report_${suiteName}_${timestamp()}.md`)

    const passed = results.filter(r => r.success).length
    const failed = results.filter(r => !r.success).length
    const totalTime = results.reduce((sum, r) => sum + (r.processingTimeMs || 0), 0)

    let md = `# ${title}\n\n`
    md += `| Metric | Value |\n`
    md += `|--------|-------|\n`
    md += `| **Generated** | ${new Date().toISOString()} |\n`
    md += `| **Suite** | ${suiteName} |\n`
    md += `| **Total Tests** | ${results.length} |\n`
    md += `| **Passed** | ✅ ${passed} |\n`
    md += `| **Failed** | ❌ ${failed} |\n`
    md += `| **Total Time** | ${Math.round(totalTime / 1000)}s |\n\n`
    md += `---\n\n`

    for (const r of results) {
        md += `## ${r.success ? '✅' : '❌'} ${r.name}\n\n`
        md += `**ID:** \`${r.id}\`\n`
        md += `**Description:** ${r.description}\n`
        md += `**Status:** ${r.success ? 'SUCCESS' : 'FAILED'}\n`
        md += `**Processing Time:** ${r.processingTimeMs}ms\n`

        if (r.success) {
            if (r.gemsUsed !== undefined) md += `**Gems Used:** ${r.gemsUsed}\n`
            if (r.gemsRemaining !== undefined) md += `**Gems Remaining:** ${r.gemsRemaining}\n`
            if (r.pipelineModules) md += `**Pipeline Modules:** ${r.pipelineModules.join(', ')}\n`
            if (r.promptBlocksApplied) md += `**Prompt Blocks:** ${r.promptBlocksApplied.join(', ')}\n`
            if (r.cached) md += `**Cached:** Yes\n`
            if (r.warning) md += `\n> ⚠️ **Warning:** ${r.warning}\n`

            md += `\n### Before / After\n\n`
            md += `| Model (Input) | Result (Output) |\n`
            md += `|---|---|\n`

            const modelFile = `${r.id}_model.${r.modelExt || 'jpg'}`
            const resultFile = `${r.id}_result.jpg`
            md += `| ![Model](${modelFile}) | ![Result](${resultFile}) |\n\n`

            if (r.clothing && r.clothing.length > 0) {
                md += `**Clothing Applied:**\n\n`
                r.clothing.forEach((item, idx) => {
                    md += `![${item.name || `Item ${idx}`}](${r.id}_clothing_${idx}.png)\n\n`
                })
            }

            if (r.visualChecks && r.visualChecks.length > 0) {
                md += `### Visual Checklist\n\n`
                r.visualChecks.forEach(check => {
                    md += `- [ ] ${check}\n`
                })
                md += `\n`
            }
        } else {
            md += `**Error:** ${r.error}\n`
        }

        md += `\n---\n\n`
    }

    // Standard checklist at end
    md += `## General Review Checklist\n\n`
    md += `- [ ] Face preserved (same person, features unchanged)\n`
    md += `- [ ] Clothing applied correctly\n`
    md += `- [ ] Natural body proportions maintained\n`
    md += `- [ ] Fabric texture realistic\n`
    md += `- [ ] No artifacts or distortions\n`
    md += `- [ ] Background consistent with original\n`

    writeFileSync(reportPath, md)
    return reportPath
}

/**
 * Print console summary of results
 */
export function printSummary(results, log) {
    const passed = results.filter(r => r.success).length
    const failed = results.filter(r => !r.success).length
    const totalTime = results.reduce((sum, r) => sum + (r.processingTimeMs || 0), 0)

    console.log('\n╔══════════════════════════════════════════════════════════╗')
    console.log(`║  Results: ${passed} passed, ${failed} failed (${Math.round(totalTime / 1000)}s total)`)
    console.log('╚══════════════════════════════════════════════════════════╝\n')

    if (failed > 0) {
        log('❌', 'Failed tests:')
        results.filter(r => !r.success).forEach(r => {
            log('  ', `${r.id}: ${r.error}`)
        })
    }
}

function timestamp() {
    return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
}
