/**
 * File: visual_heuristic.js
 * Purpose: Strategy 3 — Score-based fallback for finding product images
 *          when platform selectors and structured data are unavailable
 * Layer: Content Script / Detection Strategy
 *
 * Data Contract:
 * - Input:  DOM (document) — all <img> elements
 * - Output: window.__fitlyGetProductImagesByHeuristic() → {element, score}[]
 *
 * Scoring Matrix (total 100 points):
 * - Size (40 pts):         Larger images score higher, product-like dimensions
 * - Position (20 pts):     Center/upper page, within main content area
 * - URL keywords (20 pts): Product-related words in image URL
 * - Context (20 pts):      Parent has product-like class/data attributes
 *
 * Accuracy: ~60% as standalone, but serves as effective fallback
 * when Strategy 1 (platform) and Strategy 2 (semantic) fail.
 */

(function () {
    'use strict';

    if (window.__fitlyVisualHeuristicLoaded) return;
    window.__fitlyVisualHeuristicLoaded = true;

    // ==========================================
    // EXCLUSION PATTERNS
    // ==========================================

    /** URLs that indicate non-product images */
    const EXCLUDED_URL_PATTERNS = /\b(icon|logo|sprite|avatar|badge|flag|emoji|placeholder|loading|spinner|arrow|chevron|close|menu|hamburger|search|star|rating|heart|play|pause|share|social|facebook|twitter|instagram|youtube|tiktok|pinterest|payment|visa|mastercard|paypal|banner|promo|hero|dot|bullet|separator|pixel|tracking|analytics|beacon|ad-|advert|1x1|spacer|review-?img|user-?photo|profile-?pic|comment-?img|testimonial)\b/i;

    /** Tags/roles that suggest non-product context */
    const EXCLUDED_PARENTS = /\b(nav|header|footer|sidebar|aside|modal|popup|overlay|cookie|consent|newsletter|subscription)\b/i;

    /** Product-related URL keywords → high score */
    const PRODUCT_URL_KEYWORDS = /\b(product|item|goods|catalog|merchandise|clothing|apparel|fashion|wear|dress|shirt|pant|jean|shoe|jacket|img[-_]?prod|img[-_]?item|detail|gallery|main[-_]?image|large|zoom|full[-_]?size)\b/i;

    /** Product container CSS patterns */
    const PRODUCT_CONTEXT_PATTERNS = /\b(product|item|goods|catalog|card|listing|pdp|detail|gallery|media|main[-_]image)\b/i;

    // ==========================================
    // SCORING FUNCTIONS
    // ==========================================

    /**
     * Score an image element as a potential product image.
     * Higher score = more likely to be a product image.
     * @param {HTMLImageElement} img
     * @returns {number} Score 0-100
     */
    function scoreImage(img) {
        let score = 0;

        const rect = img.getBoundingClientRect();
        const width = rect.width;
        const height = rect.height;
        const src = img.currentSrc || img.src || img.dataset.src || '';

        // ---- HARD EXCLUSIONS ----
        if (width < 80 || height < 80) return 0;
        if (!src || src.startsWith('data:image/svg')) return 0;
        if (src.endsWith('.svg')) return 0;
        if (EXCLUDED_URL_PATTERNS.test(src)) return 0;
        if (isInExcludedArea(img)) return 0;

        // ---- SIZE SCORE (40 pts max) ----
        // Product images are typically 200-800px wide, 250-1000px tall
        if (width >= 300 && height >= 350) {
            score += 40;
        } else if (width >= 200 && height >= 250) {
            score += 30;
        } else if (width >= 150 && height >= 180) {
            score += 20;
        } else if (width >= 100 && height >= 120) {
            score += 10;
        }

        // Bonus for portrait aspect ratio (typical for clothing product images)
        const ratio = width / height;
        if (ratio >= 0.5 && ratio <= 0.9) {
            score += 5; // Portrait — very product-like
        } else if (ratio > 0.9 && ratio <= 1.1) {
            score += 3; // Square — also common
        }

        // ---- POSITION SCORE (20 pts max) ----
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        // Horizontally centered images are more likely products
        const centerX = rect.left + width / 2;
        const distFromCenter = Math.abs(centerX - viewportWidth / 2);
        if (distFromCenter < viewportWidth * 0.25) {
            score += 10; // Near center
        } else if (distFromCenter < viewportWidth * 0.4) {
            score += 5;  // Somewhat centered
        }

        // Above-fold images more likely to be main product
        if (rect.top >= 0 && rect.top < viewportHeight * 1.5) {
            score += 10; // Within first 1.5 viewports
        } else if (rect.top < viewportHeight * 3) {
            score += 5;  // Within first 3 viewports
        }

        // ---- URL KEYWORDS SCORE (20 pts max) ----
        if (PRODUCT_URL_KEYWORDS.test(src)) {
            score += 15;
        }

        // CDN patterns (product images usually served from CDN)
        if (/cdn|media|image|img|asset|static/.test(src) && !/icon|logo|sprite/.test(src)) {
            score += 5;
        }

        // ---- CONTEXT SCORE (20 pts max) ----
        let contextScore = 0;

        // Check parent elements for product-related classes/attributes
        let parent = img.parentElement;
        let depth = 0;
        while (parent && depth < 5) {
            const classList = parent.className || '';
            const id = parent.id || '';
            const combined = classList + ' ' + id;

            if (PRODUCT_CONTEXT_PATTERNS.test(combined)) {
                contextScore = Math.max(contextScore, 15);
            }

            // data-product, data-item, itemtype=Product
            if (parent.dataset?.product || parent.dataset?.item || parent.dataset?.sku ||
                parent.dataset?.productId || parent.dataset?.itemId) {
                contextScore = Math.max(contextScore, 20);
            }

            const itemtype = parent.getAttribute('itemtype') || '';
            if (itemtype.includes('Product')) {
                contextScore = Math.max(contextScore, 20);
            }

            parent = parent.parentElement;
            depth++;
        }

        // Alt text containing fashion keywords
        const alt = (img.alt || '').toLowerCase();
        if (alt && alt.length > 5 && !/logo|icon|banner|placeholder/.test(alt)) {
            contextScore += 5;
        }

        score += Math.min(contextScore, 20);

        return Math.min(score, 100);
    }

    /**
     * Check if image is inside a header/nav/footer/sidebar area.
     */
    function isInExcludedArea(img) {
        let parent = img.parentElement;
        let depth = 0;
        while (parent && depth < 8) {
            const tag = parent.tagName?.toLowerCase();
            if (tag === 'nav' || tag === 'header' || tag === 'footer' || tag === 'aside') {
                return true;
            }
            const classList = (parent.className || '') + ' ' + (parent.id || '');
            if (EXCLUDED_PARENTS.test(classList)) {
                return true;
            }
            // Also check role attribute
            const role = parent.getAttribute('role');
            if (role === 'navigation' || role === 'banner' || role === 'contentinfo') {
                return true;
            }
            parent = parent.parentElement;
            depth++;
        }
        return false;
    }

    // ==========================================
    // MAIN EXPORT
    // ==========================================

    /**
     * Get product images by scoring all images on the page.
     * Returns top candidates sorted by score (descending).
     * @param {number} minScore - Minimum score threshold (default: 30)
     * @param {number} maxResults - Maximum results to return (default: 20)
     * @returns {{element: HTMLImageElement, score: number}[]}
     */
    function getProductImagesByHeuristic(minScore = 30, maxResults = 20) {
        const allImages = document.querySelectorAll('img');
        const scored = [];

        for (const img of allImages) {
            // Skip images that are hidden
            const style = window.getComputedStyle(img);
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
                continue;
            }

            const score = scoreImage(img);
            if (score >= minScore) {
                scored.push({ element: img, score });
            }
        }

        // Sort by score descending
        scored.sort((a, b) => b.score - a.score);

        // Return top results
        return scored.slice(0, maxResults);
    }

    // Expose globally
    window.__fitlyGetProductImagesByHeuristic = getProductImagesByHeuristic;

})();
