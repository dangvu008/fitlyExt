/**
 * File: image_detection_orchestrator.js
 * Purpose: Orchestrate 3 image detection strategies, merge and rank results
 * Layer: Content Script / Detection Orchestrator
 *
 * Data Contract:
 * - Input:  Results from 3 strategies (platform, semantic, heuristic)
 * - Output: window.__fitlyDetectProductImages() → HTMLImageElement[]
 *           Deduplicated, ranked list of product images
 *
 * Flow:
 * 1. Run Strategy 1 (Platform) → confidence 10/10
 * 2. Run Strategy 2 (Semantic) → confidence 8/10
 * 3. Run Strategy 3 (Heuristic) → variable confidence (normalized to 1-6)
 * 4. Merge results → deduplicate by image src → sum confidence scores
 * 5. Return sorted by total confidence (highest first)
 *
 * Integration: inject_image_hover_button.js calls this during scanImages()
 *              to get additional images that basic img scan might miss.
 */

(function () {
    'use strict';

    if (window.__fitlyOrchestratorLoaded) return;
    window.__fitlyOrchestratorLoaded = true;

    // ==========================================
    // RESULT MERGER
    // ==========================================

    /**
     * Get the canonical src URL for deduplication.
     * Handles lazy-load attributes and protocol-relative URLs.
     */
    function getCanonicalSrc(img) {
        const src = img.currentSrc || img.src
            || img.dataset.src || img.dataset.lazySrc
            || img.dataset.lazy || img.dataset.original || '';
        if (src.startsWith('//')) return 'https:' + src;
        return src;
    }

    /**
     * Run all 3 detection strategies, merge results.
     * Each image gets a cumulative confidence score from all strategies that found it.
     * @returns {HTMLImageElement[]} Ranked list of product images
     */
    function detectProductImages() {
        const results = new Map(); // canonical_src → { element, score, sources }

        function addResult(img, confidence, source) {
            const src = getCanonicalSrc(img);
            if (!src || src.startsWith('data:')) return;

            if (results.has(src)) {
                const existing = results.get(src);
                existing.score += confidence;
                existing.sources.push(source);
            } else {
                results.set(src, {
                    element: img,
                    score: confidence,
                    sources: [source],
                });
            }
        }

        // ---- Strategy 1: Platform Detector (highest confidence) ----
        try {
            if (typeof window.__fitlyGetProductImagesByPlatform === 'function') {
                const platformImages = window.__fitlyGetProductImagesByPlatform();
                for (const img of platformImages) {
                    addResult(img, 10, 'platform');
                }
            }
        } catch (e) {
            console.warn('[Fitly Orchestrator] Platform strategy error:', e);
        }

        // ---- Strategy 2: Semantic Analyzer (high confidence) ----
        try {
            if (typeof window.__fitlyGetProductImagesBySemantic === 'function') {
                const semanticImages = window.__fitlyGetProductImagesBySemantic();
                for (const img of semanticImages) {
                    addResult(img, 8, 'semantic');
                }
            }
        } catch (e) {
            console.warn('[Fitly Orchestrator] Semantic strategy error:', e);
        }

        // ---- Strategy 3: Visual Heuristic (variable confidence) ----
        try {
            if (typeof window.__fitlyGetProductImagesByHeuristic === 'function') {
                const heuristicResults = window.__fitlyGetProductImagesByHeuristic(30, 15);
                for (const { element, score } of heuristicResults) {
                    // Normalize heuristic score (0-100) to confidence (1-6)
                    const confidence = Math.max(1, Math.min(6, Math.round(score / 16.7)));
                    addResult(element, confidence, 'heuristic');
                }
            }
        } catch (e) {
            console.warn('[Fitly Orchestrator] Heuristic strategy error:', e);
        }

        // ---- Rank by cumulative confidence, return elements ----
        const ranked = [...results.values()]
            .sort((a, b) => b.score - a.score)
            .map(r => r.element);

        return ranked;
    }

    // Expose globally for inject_image_hover_button.js
    window.__fitlyDetectProductImages = detectProductImages;

})();
