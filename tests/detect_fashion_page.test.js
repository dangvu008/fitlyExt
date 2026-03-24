/**
 * File: tests/detect_fashion_page.test.js
 * Purpose: Test fashion page detection logic — domain whitelist, keyword detection, exclusions
 * Layer: Testing
 *
 * Strategy:
 *   We can't import the IIFE directly, so we test the detection functions
 *   by extracting the testable logic into a shared test helper.
 *   Instead, we replicate the core detection rules and test them.
 */

import { describe, it, expect, beforeEach } from 'vitest'

// ── Replicate core detection rules from detect_fashion_page.js ──
// These are the same rules used in the IIFE. We test them independently.

const FASHION_DOMAINS = [
    'shopee.vn', 'lazada.vn', 'tiki.vn', 'zara.com', 'hm.com',
    'uniqlo.com', 'asos.com', 'shein.com', 'nike.com', 'adidas.com',
    'farfetch.com', 'net-a-porter.com', 'gucci.com', 'mango.com',
    'zozo.jp', 'musinsa.com', 'taobao.com', 'zalora.com',
    'coolmate.me', 'routine.vn', 'canifa.com',
]

function isDomainWhitelisted(hostname) {
    const host = hostname.toLowerCase()
    return FASHION_DOMAINS.some(domain => host === domain || host.endsWith('.' + domain))
}

const MARKETPLACE_FASHION_PATHS = {
    'amazon': /\/(fashion|clothing|shoes|bags|accessories|dp\/[A-Z0-9]+)/i,
    'ebay': /\/(fashion|clothing|shoes|sch\/.*clothing)/i,
}

function isMarketplaceFashionPath(hostname, pathname) {
    const host = hostname.toLowerCase()
    for (const [key, regex] of Object.entries(MARKETPLACE_FASHION_PATHS)) {
        if (host.includes(key) && regex.test(pathname)) return true
    }
    return false
}

const EXCLUDED_PATH_PATTERNS = [
    /\/(login|signin|sign-in|signup|sign-up|register)/i,
    /\/(cart|checkout|payment|order)/i,
    /\/(account|profile|settings|preferences)/i,
    /\/(help|support|faq|contact|about)/i,
    /\/(terms|privacy|policy)/i,
]

function isExcludedPath(pathname) {
    return EXCLUDED_PATH_PATTERNS.some(pattern => pattern.test(pathname))
}

const FASHION_KEYWORDS = new RegExp([
    'fashion', 'clothing', 'apparel', 'wear', 'outfit', 'dress', 'shirt',
    'jacket', 'shoes', 'sneaker', 'handbag', 'style', 'boutique',
    'thời trang', 'quần áo', 'váy', 'đầm', 'giày',
    'ファッション', 'ウェア', 'アパレル',
    '패션', '의류', '옷',
    '时尚', '服装',
].join('|'), 'iu')

function hasPageFashionKeywords(text) {
    return FASHION_KEYWORDS.test(text)
}

// ── TESTS ──

describe('detect_fashion_page — domain whitelist', () => {
    it('matches exact fashion domains', () => {
        expect(isDomainWhitelisted('zara.com')).toBe(true)
        expect(isDomainWhitelisted('shopee.vn')).toBe(true)
        expect(isDomainWhitelisted('nike.com')).toBe(true)
        expect(isDomainWhitelisted('farfetch.com')).toBe(true)
    })

    it('matches subdomains of fashion domains', () => {
        expect(isDomainWhitelisted('www.zara.com')).toBe(true)
        expect(isDomainWhitelisted('m.shopee.vn')).toBe(true)
        expect(isDomainWhitelisted('shop.hm.com')).toBe(true)
    })

    it('rejects non-fashion domains', () => {
        expect(isDomainWhitelisted('google.com')).toBe(false)
        expect(isDomainWhitelisted('youtube.com')).toBe(false)
        expect(isDomainWhitelisted('github.com')).toBe(false)
        expect(isDomainWhitelisted('stackoverflow.com')).toBe(false)
    })

    it('rejects domains that contain fashion domain as substring', () => {
        // "notzara.com" should NOT match "zara.com"
        expect(isDomainWhitelisted('notzara.com')).toBe(false)
        expect(isDomainWhitelisted('fakeshopee.vn')).toBe(false)
    })

    it('is case-insensitive', () => {
        expect(isDomainWhitelisted('ZARA.COM')).toBe(true)
        expect(isDomainWhitelisted('Shopee.VN')).toBe(true)
    })
})

describe('detect_fashion_page — marketplace paths', () => {
    it('detects Amazon fashion sub-paths', () => {
        expect(isMarketplaceFashionPath('amazon.com', '/fashion/mens')).toBe(true)
        expect(isMarketplaceFashionPath('amazon.com', '/clothing/women')).toBe(true)
        expect(isMarketplaceFashionPath('amazon.com', '/dp/B09XXXX')).toBe(true)
    })

    it('rejects Amazon non-fashion paths', () => {
        expect(isMarketplaceFashionPath('amazon.com', '/electronics/laptop')).toBe(false)
        expect(isMarketplaceFashionPath('amazon.com', '/books/fiction')).toBe(false)
    })

    it('detects eBay fashion paths', () => {
        expect(isMarketplaceFashionPath('ebay.com', '/fashion/sneakers')).toBe(true)
    })

    it('rejects non-marketplace domains', () => {
        expect(isMarketplaceFashionPath('google.com', '/fashion')).toBe(false)
    })
})

describe('detect_fashion_page — excluded paths', () => {
    it('excludes login/auth pages', () => {
        expect(isExcludedPath('/login')).toBe(true)
        expect(isExcludedPath('/signin')).toBe(true)
        expect(isExcludedPath('/sign-up')).toBe(true)
        expect(isExcludedPath('/register')).toBe(true)
    })

    it('excludes cart/checkout pages', () => {
        expect(isExcludedPath('/cart')).toBe(true)
        expect(isExcludedPath('/checkout')).toBe(true)
        expect(isExcludedPath('/payment')).toBe(true)
    })

    it('excludes account/settings pages', () => {
        expect(isExcludedPath('/account')).toBe(true)
        expect(isExcludedPath('/profile')).toBe(true)
        expect(isExcludedPath('/settings')).toBe(true)
    })

    it('excludes help/policy pages', () => {
        expect(isExcludedPath('/help')).toBe(true)
        expect(isExcludedPath('/privacy')).toBe(true)
        expect(isExcludedPath('/terms')).toBe(true)
    })

    it('allows product pages', () => {
        expect(isExcludedPath('/products/summer-dress')).toBe(false)
        expect(isExcludedPath('/collections/new-arrivals')).toBe(false)
        expect(isExcludedPath('/')).toBe(false)
    })
})

describe('detect_fashion_page — keyword detection', () => {
    it('detects English fashion keywords', () => {
        expect(hasPageFashionKeywords('Summer Fashion Collection 2024')).toBe(true)
        expect(hasPageFashionKeywords('Women Clothing Store')).toBe(true)
        expect(hasPageFashionKeywords('Running Shoes Sale')).toBe(true)
        expect(hasPageFashionKeywords('Designer Handbag Boutique')).toBe(true)
    })

    it('detects Vietnamese keywords', () => {
        expect(hasPageFashionKeywords('Thời trang nam nữ')).toBe(true)
        expect(hasPageFashionKeywords('Quần áo trẻ em')).toBe(true)
        expect(hasPageFashionKeywords('Váy đẹp giá rẻ')).toBe(true)
        expect(hasPageFashionKeywords('Giày chạy bộ')).toBe(true)
    })

    it('detects Japanese keywords', () => {
        expect(hasPageFashionKeywords('ファッション通販')).toBe(true)
        expect(hasPageFashionKeywords('メンズウェア新作')).toBe(true)
    })

    it('detects Korean keywords', () => {
        expect(hasPageFashionKeywords('패션 온라인 쇼핑')).toBe(true)
        expect(hasPageFashionKeywords('의류 브랜드')).toBe(true)
    })

    it('detects Chinese keywords', () => {
        expect(hasPageFashionKeywords('时尚购物')).toBe(true)
        expect(hasPageFashionKeywords('服装品牌')).toBe(true)
    })

    it('rejects non-fashion text', () => {
        expect(hasPageFashionKeywords('Best restaurants in town')).toBe(false)
        expect(hasPageFashionKeywords('Programming tutorials')).toBe(false)
        expect(hasPageFashionKeywords('Stock market news')).toBe(false)
    })
})
