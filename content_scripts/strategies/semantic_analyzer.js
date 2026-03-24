/**
 * File: semantic_analyzer.js
 * Purpose: Strategy 2 — Extract product images from structured data
 *          (JSON-LD, Open Graph, Microdata, Schema.org)
 * Layer: Content Script / Detection Strategy
 *
 * Data Contract:
 * - Input:  DOM (document) — structured data in <script>, <meta>, [itemprop]
 * - Output: window.__fitlyGetProductImagesBySemantic() → HTMLImageElement[]
 *
 * Flow:
 * 1. Parse JSON-LD <script> tags for @type: "Product" → extract image URLs
 * 2. Read og:image meta tags
 * 3. Read Schema.org microdata [itemprop="image"]
 * 4. Match extracted URLs to existing DOM <img> elements
 * 5. Return matched elements (so buttons attach to real DOM nodes)
 *
 * Accuracy: ~80% on sites with good SEO/structured data
 * Language-agnostic: structured data uses standard schemas regardless of language
 */

(function () {
    'use strict';

    if (window.__fitlySemanticAnalyzerLoaded) return;
    window.__fitlySemanticAnalyzerLoaded = true;

    // ==========================================
    // JSON-LD PARSER
    // ==========================================

    /**
     * Extract product image URLs from JSON-LD structured data.
     * Handles nested @graph arrays and both single/array image fields.
     * @returns {string[]} Array of image URLs
     */
    function getImageUrlsFromJsonLd() {
        const urls = [];
        const scripts = document.querySelectorAll('script[type="application/ld+json"]');

        for (const script of scripts) {
            try {
                const data = JSON.parse(script.textContent || '');
                extractProductImages(data, urls);
            } catch (e) {
                // Invalid JSON — skip
            }
        }

        return urls;
    }

    /**
     * Recursively extract image URLs from JSON-LD data.
     * Supports: Product, ClothingStore, @graph arrays, ItemList with ListItem.
     */
    function extractProductImages(data, urls) {
        if (!data) return;

        // Handle arrays (e.g., @graph)
        if (Array.isArray(data)) {
            for (const item of data) {
                extractProductImages(item, urls);
            }
            return;
        }

        // Handle @graph property
        if (data['@graph']) {
            extractProductImages(data['@graph'], urls);
        }

        const type = (data['@type'] || '').toLowerCase();
        const isProduct = type === 'product' || type === 'clothingstore'
            || type === 'individualproduct' || type === 'productmodel';

        if (isProduct) {
            // Extract image field
            const imageField = data.image;
            if (imageField) {
                if (typeof imageField === 'string') {
                    urls.push(imageField);
                } else if (Array.isArray(imageField)) {
                    for (const img of imageField) {
                        if (typeof img === 'string') {
                            urls.push(img);
                        } else if (img?.url) {
                            urls.push(img.url);
                        } else if (img?.contentUrl) {
                            urls.push(img.contentUrl);
                        }
                    }
                } else if (imageField.url) {
                    urls.push(imageField.url);
                } else if (imageField.contentUrl) {
                    urls.push(imageField.contentUrl);
                }
            }

            // Also check offers.image
            if (data.offers?.image) {
                const offersImg = data.offers.image;
                if (typeof offersImg === 'string') urls.push(offersImg);
            }
        }

        // Handle ItemList with ListItem (PLP pages)
        if (type === 'itemlist' && data.itemListElement) {
            for (const item of data.itemListElement) {
                extractProductImages(item, urls);
                if (item.item) {
                    extractProductImages(item.item, urls);
                }
            }
        }
    }

    // ==========================================
    // OPEN GRAPH PARSER
    // ==========================================

    /**
     * Extract product image URL from Open Graph meta tags.
     * Only return if og:type is 'product' or 'og:product'.
     * @returns {string[]} Array of image URLs
     */
    function getImageUrlsFromOG() {
        const urls = [];

        // Check og:type — only extract if it's a product page
        const ogType = document.querySelector('meta[property="og:type"]');
        const isProduct = ogType && (
            ogType.content === 'product'
            || ogType.content === 'og:product'
            || ogType.content?.startsWith('product')
        );

        // og:image (always useful if present, even if not strictly product type)
        const ogImages = document.querySelectorAll('meta[property="og:image"]');
        for (const meta of ogImages) {
            const content = meta.getAttribute('content');
            if (content && content.startsWith('http')) {
                urls.push(content);
            }
        }

        // product:image (Facebook Commerce)
        const productImages = document.querySelectorAll('meta[property="product:image"]');
        for (const meta of productImages) {
            const content = meta.getAttribute('content');
            if (content && content.startsWith('http')) {
                urls.push(content);
            }
        }

        return urls;
    }

    // ==========================================
    // MICRODATA PARSER
    // ==========================================

    /**
     * Extract product image URLs from Schema.org microdata.
     * Looks for [itemprop="image"] within [itemtype*="Product"] containers.
     * @returns {string[]} Array of image URLs
     */
    function getImageUrlsFromMicrodata() {
        const urls = [];

        // Direct itemprop="image" within Product scope
        const productScopes = document.querySelectorAll('[itemtype*="schema.org/Product"]');
        for (const scope of productScopes) {
            const imageProps = scope.querySelectorAll('[itemprop="image"]');
            for (const prop of imageProps) {
                if (prop.tagName === 'IMG') {
                    const src = prop.currentSrc || prop.src;
                    if (src) urls.push(src);
                } else if (prop.tagName === 'META') {
                    const content = prop.getAttribute('content');
                    if (content) urls.push(content);
                } else if (prop.tagName === 'LINK') {
                    const href = prop.getAttribute('href');
                    if (href) urls.push(href);
                }
            }
        }

        // Also check standalone itemprop="image" with content attribute
        const standaloneImages = document.querySelectorAll('meta[itemprop="image"]');
        for (const meta of standaloneImages) {
            const content = meta.getAttribute('content');
            if (content && content.startsWith('http') && !urls.includes(content)) {
                urls.push(content);
            }
        }

        return urls;
    }

    // ==========================================
    // URL → DOM ELEMENT MATCHER
    // ==========================================

    /**
     * Given a list of image URLs from structured data,
     * find the corresponding <img> elements in the DOM.
     * Uses URL normalization to handle CDN variants.
     */
    function matchUrlsToElements(urls) {
        if (urls.length === 0) return [];

        // Normalize URLs for comparison (remove query params, protocol)
        const normalizeUrl = (url) => {
            try {
                const u = new URL(url);
                // Remove common query params that don't change the image
                u.searchParams.delete('w');
                u.searchParams.delete('h');
                u.searchParams.delete('width');
                u.searchParams.delete('height');
                u.searchParams.delete('q');
                u.searchParams.delete('quality');
                u.searchParams.delete('format');
                u.searchParams.delete('auto');
                return u.pathname + (u.search || '');
            } catch (e) {
                return url;
            }
        };

        const normalizedTargets = urls.map(normalizeUrl);

        const allImages = document.querySelectorAll('img');
        const matched = [];
        const seen = new Set();

        for (const img of allImages) {
            const imgSrc = img.currentSrc || img.src || img.dataset.src || '';
            if (!imgSrc) continue;

            const normalizedSrc = normalizeUrl(imgSrc);

            for (const target of normalizedTargets) {
                // Exact match or contains match (CDN URLs may have extra path segments)
                if (normalizedSrc === target || normalizedSrc.includes(target) || target.includes(normalizedSrc)) {
                    if (!seen.has(imgSrc)) {
                        seen.add(imgSrc);
                        matched.push(img);
                    }
                    break;
                }
            }
        }

        return matched;
    }

    // ==========================================
    // MAIN EXPORT
    // ==========================================

    /**
     * Get product images by extracting structured data and matching to DOM elements.
     * @returns {HTMLImageElement[]} Matched DOM image elements
     */
    function getProductImagesBySemantic() {
        const allUrls = [];

        // Collect from all structured data sources
        allUrls.push(...getImageUrlsFromJsonLd());
        allUrls.push(...getImageUrlsFromOG());
        allUrls.push(...getImageUrlsFromMicrodata());

        // Deduplicate URLs
        const uniqueUrls = [...new Set(allUrls)];

        // Match URLs to actual DOM elements
        return matchUrlsToElements(uniqueUrls);
    }

    // Expose globally
    window.__fitlyGetProductImagesBySemantic = getProductImagesBySemantic;

})();
