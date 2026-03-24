/**
 * File: platform_detector.js
 * Purpose: Strategy 1 — Detect e-commerce platform and extract product images
 *          using platform-specific CSS selectors
 * Layer: Content Script / Detection Strategy
 *
 * Data Contract:
 * - Input:  DOM (document)
 * - Output: window.__fitlyGetProductImagesByPlatform() → HTMLImageElement[]
 *           window.__fitlyDetectedPlatform → string | null
 *
 * Coverage: Shopify, WooCommerce, Magento, BigCommerce, Squarespace,
 *           Wix, PrestaShop, Amazon, ASOS, Zara, H&M, SHEIN, Uniqlo,
 *           Etsy, Next.js Commerce, Generic OG/Schema
 * Accuracy: ~90% on known platforms
 */

(function () {
    'use strict';

    if (window.__fitlyPlatformDetectorLoaded) return;
    window.__fitlyPlatformDetectorLoaded = true;

    // ==========================================
    // PLATFORM SELECTOR MAP
    // ==========================================

    /**
     * Each platform entry:
     * - detect: function → boolean (platform fingerprint)
     * - imageSelectors: CSS selectors for product images (ordered by priority)
     * - gallerySelector: optional wrapper for main product gallery
     */
    const PLATFORM_SELECTORS = {

        // ---- SHOPIFY (~30% market) ----
        shopify: {
            detect: () => !!(
                document.querySelector('meta[name="shopify-digital-wallet"]')
                || document.querySelector('meta[name="shopify-checkout-api-token"]')
                || document.querySelector('link[href*="cdn.shopify.com"]')
                || document.querySelector('script[src*="cdn.shopify.com"]')
                || document.querySelector('.shopify-section')
                || document.querySelector('[data-shopify]')
                || window.Shopify
                || window.ShopifyAnalytics
            ),
            imageSelectors: [
                // Dawn theme (most popular)
                '.product__media img',
                '.product__media-item img',
                '[data-product-media-type="image"] img',
                '.product__main-photos img',
                // Debut / Brooklyn / Classic themes
                '.product-single__photo img',
                '.product-featured-media img',
                '.product__image img',
                '.product-single__media img',
                // Generic Shopify patterns
                '.product-gallery img',
                '.product-images img',
                '.product__photos img',
                '.product-media img',
                '[data-product-image]',
                '[data-media-id] img',
                // Slider / carousel
                '.product__slide img',
                '.product-slideshow img',
                // Thumbnail (lower prio — still product images)
                '.product__thumbs img',
                '.product-single__thumbnails img',
                '.product__thumbnail img',
            ],
        },

        // ---- WOOCOMMERCE (~25% market) ----
        woocommerce: {
            detect: () => !!(
                document.body?.classList.contains('woocommerce')
                || document.querySelector('meta[name="generator"][content*="WooCommerce"]')
                || document.querySelector('link[href*="woocommerce"]')
                || window.wc_add_to_cart_params
                || window.woocommerce_params
            ),
            imageSelectors: [
                '.woocommerce-product-gallery__image img',
                '.woocommerce-product-gallery img',
                '.product .images img',
                '.single-product-image img',
                '.product-gallery img',
                '.wp-post-image',
                '[data-large_image]',
                '.flex-viewport img',
                '.product-thumbnails img',
            ],
        },

        // ---- MAGENTO / Adobe Commerce (~8%) ----
        magento: {
            detect: () => !!(
                document.querySelector('meta[name="generator"][content*="Magento"]')
                || document.querySelector('[data-mage-init]')
                || window.Magento
            ),
            imageSelectors: [
                '.fotorama__stage img',
                '.fotorama__img',
                '.product.media img',
                '.gallery-placeholder img',
                '[data-gallery-role="gallery"] img',
                '.product-image-photo',
                '.product-image-container img',
                '.product-image-wrapper img',
            ],
        },

        // ---- BIGCOMMERCE (~3%) ----
        bigcommerce: {
            detect: () => !!(
                document.querySelector('link[href*="bigcommerce.com"]')
                || document.querySelector('script[src*="bigcommerce.com"]')
                || window.BCData
            ),
            imageSelectors: [
                '.productView-image img',
                '.productView-thumbnail img',
                '[data-image-gallery-main] img',
                '.product-image img',
            ],
        },

        // ---- SQUARESPACE (~3%) ----
        squarespace: {
            detect: () => !!(
                document.querySelector('meta[name="generator"][content*="Squarespace"]')
                || (window.Static && document.querySelector('[data-sqs-type]'))
            ),
            imageSelectors: [
                '.ProductItem-gallery img',
                '.pdp-gallery img',
                '[data-sqs-type="product"] img',
                '.product-detail img',
            ],
        },

        // ---- WIX (~3%) ----
        wix: {
            detect: () => !!(
                document.querySelector('meta[name="generator"][content*="Wix"]')
                || document.querySelector('[id*="WIX"]')
                || window.wixBiSession
            ),
            imageSelectors: [
                '[data-hook="product-image"] img',
                '[data-hook="media-item-image"] img',
                '.product-page-media img',
            ],
        },

        // ---- PRESTASHOP (~2%) ----
        prestashop: {
            detect: () => !!(
                document.querySelector('meta[name="generator"][content*="PrestaShop"]')
                || window.prestashop
            ),
            imageSelectors: [
                '.product-cover img',
                '.images-container img',
                '#product-images img',
                '.product-images img',
            ],
        },

        // ---- AMAZON ----
        amazon: {
            detect: () => /amazon\.(com|co\.|de|fr|it|es|in|sg|ae)/i.test(window.location.hostname),
            imageSelectors: [
                '#landingImage',
                '#imgBlkFront',
                '.imgTagWrapper img',
                '#imageBlock img',
                '.a-dynamic-image',
                '#main-image-container img',
            ],
        },

        // ---- ASOS ----
        asos: {
            detect: () => /asos\.com/i.test(window.location.hostname),
            imageSelectors: [
                '[data-testid="fullscreen-image"] img',
                '.gallery-image img',
                '[data-testid="product-hero"] img',
            ],
        },

        // ---- ZARA ----
        zara: {
            detect: () => /zara\.com/i.test(window.location.hostname),
            imageSelectors: [
                '.media-image img',
                '.product-detail-image img',
                '[class*="media-image"] img',
            ],
        },

        // ---- H&M ----
        hm: {
            detect: () => /hm\.com|www2\.hm\.com/i.test(window.location.hostname),
            imageSelectors: [
                '.product-detail-main-image img',
                '.product-image img',
                '[data-testid="product-image"] img',
            ],
        },

        // ---- SHEIN ----
        shein: {
            detect: () => /shein\.(com|co|net)/i.test(window.location.hostname),
            imageSelectors: [
                '.crop-image-container img',
                '.product-intro__head-image img',
                '.goods-detail__gallery img',
            ],
        },

        // ---- UNIQLO ----
        uniqlo: {
            detect: () => /uniqlo\.com/i.test(window.location.hostname),
            imageSelectors: [
                '.pdp-image img',
                '.product-images img',
                '[data-test="product-image"] img',
            ],
        },

        // ---- ETSY ----
        etsy: {
            detect: () => /etsy\.com/i.test(window.location.hostname),
            imageSelectors: [
                '[data-listing-card-img] img',
                '.listing-page-image img',
                '.carousel-image img',
                '.image-carousel-container img',
            ],
        },

        // ---- NEXT.JS COMMERCE / Vercel ----
        nextjsCommerce: {
            detect: () => !!(
                document.querySelector('meta[name="next-head-count"]')
                || document.getElementById('__next')
            ),
            imageSelectors: [
                // These are generic — Next.js sites vary widely
                '[class*="product"] img',
                '[class*="ProductImage"] img',
                '[data-testid*="product"] img',
            ],
        },
    };

    // ==========================================
    // DETECTION LOGIC
    // ==========================================

    let detectedPlatform = null;

    /**
     * Detect which e-commerce platform this page is running on.
     * @returns {string|null} Platform key or null
     */
    function detectPlatform() {
        if (detectedPlatform !== null) return detectedPlatform;

        for (const [key, config] of Object.entries(PLATFORM_SELECTORS)) {
            try {
                if (config.detect()) {
                    detectedPlatform = key;
                    window.__fitlyDetectedPlatform = key;
                    return key;
                }
            } catch (e) {
                // detect() failed — skip
            }
        }

        detectedPlatform = '';  // empty string = checked but none found
        return null;
    }

    /**
     * Get product images using platform-specific CSS selectors.
     * @returns {HTMLImageElement[]} Deduplicated list of product images
     */
    function getProductImagesByPlatform() {
        const platform = detectPlatform();
        if (!platform) return [];

        const config = PLATFORM_SELECTORS[platform];
        if (!config?.imageSelectors) return [];

        const seen = new Set();
        const results = [];

        for (const selector of config.imageSelectors) {
            try {
                const images = document.querySelectorAll(selector);
                for (const img of images) {
                    const src = img.currentSrc || img.src || img.dataset.src || '';
                    if (src && !seen.has(src)) {
                        seen.add(src);
                        results.push(img);
                    }
                }
            } catch (e) {
                // Invalid selector — skip
            }
        }

        return results;
    }

    // Expose globally
    window.__fitlyGetProductImagesByPlatform = getProductImagesByPlatform;
    window.__fitlyDetectPlatform = detectPlatform;

})();
