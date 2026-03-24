/**
 * File: validator.test.js
 * Purpose: Unit tests for lib/validator.js centralized validation module
 * Layer: Testing
 */

import { describe, it, expect } from 'vitest';
import {
    isValidImageUrl,
    isValidBase64Image,
    isValidImageSource,
    isValidOutfitData,
    isValidWardrobeItem,
    sanitizeString,
    isValidUUID,
} from '../lib/validator.js';

describe('isValidImageUrl', () => {
    it('accepts https URLs', () => {
        expect(isValidImageUrl('https://storage.supabase.co/img.jpg')).toBe(true);
    });

    it('accepts http URLs', () => {
        expect(isValidImageUrl('http://example.com/photo.png')).toBe(true);
    });

    it('rejects data: URIs', () => {
        expect(isValidImageUrl('data:image/png;base64,abc123')).toBe(false);
    });

    it('rejects null/undefined/empty', () => {
        expect(isValidImageUrl(null)).toBe(false);
        expect(isValidImageUrl(undefined)).toBe(false);
        expect(isValidImageUrl('')).toBe(false);
    });

    it('rejects non-string types', () => {
        expect(isValidImageUrl(42)).toBe(false);
        expect(isValidImageUrl({})).toBe(false);
    });

    it('trims whitespace before validation', () => {
        expect(isValidImageUrl('  https://example.com/img.jpg  ')).toBe(true);
    });
});

describe('isValidBase64Image', () => {
    it('accepts data:image/* prefix', () => {
        expect(isValidBase64Image('data:image/png;base64,abc123')).toBe(true);
        expect(isValidBase64Image('data:image/jpeg;base64,xyz')).toBe(true);
    });

    it('rejects non-image data URIs', () => {
        expect(isValidBase64Image('data:text/plain;base64,abc')).toBe(false);
    });

    it('rejects null/undefined', () => {
        expect(isValidBase64Image(null)).toBe(false);
        expect(isValidBase64Image(undefined)).toBe(false);
    });
});

describe('isValidImageSource', () => {
    it('accepts both URL and base64', () => {
        expect(isValidImageSource('https://example.com/img.jpg')).toBe(true);
        expect(isValidImageSource('data:image/png;base64,abc')).toBe(true);
    });

    it('rejects invalid sources', () => {
        expect(isValidImageSource('ftp://files.com/img.jpg')).toBe(false);
        expect(isValidImageSource('')).toBe(false);
    });
});

describe('isValidOutfitData', () => {
    it('valid when result_image_url present', () => {
        expect(isValidOutfitData({ result_image_url: 'https://img.com/1.jpg' })).toEqual({ valid: true });
    });

    it('valid when result_image present', () => {
        expect(isValidOutfitData({ result_image: 'data:image/png;base64,abc' })).toEqual({ valid: true });
    });

    it('invalid when no image field', () => {
        const r = isValidOutfitData({ name: 'test' });
        expect(r.valid).toBe(false);
        expect(r.reason).toContain('result_image');
    });

    it('invalid for null/undefined/non-object', () => {
        expect(isValidOutfitData(null).valid).toBe(false);
        expect(isValidOutfitData(undefined).valid).toBe(false);
        expect(isValidOutfitData('string').valid).toBe(false);
    });
});

describe('isValidWardrobeItem', () => {
    it('valid with imageUrl', () => {
        expect(isValidWardrobeItem({ imageUrl: 'https://img.com/shirt.jpg' })).toEqual({ valid: true });
    });

    it('valid with image_url (snake_case)', () => {
        expect(isValidWardrobeItem({ image_url: 'https://img.com/shirt.jpg' })).toEqual({ valid: true });
    });

    it('valid with base64 imageUrl', () => {
        expect(isValidWardrobeItem({ imageUrl: 'data:image/png;base64,abc' })).toEqual({ valid: true });
    });

    it('invalid with non-URL imageUrl', () => {
        const r = isValidWardrobeItem({ imageUrl: 'not-a-url' });
        expect(r.valid).toBe(false);
    });

    it('invalid for null/undefined', () => {
        expect(isValidWardrobeItem(null).valid).toBe(false);
        expect(isValidWardrobeItem(undefined).valid).toBe(false);
    });
});

describe('sanitizeString', () => {
    it('trims whitespace', () => {
        expect(sanitizeString('  hello  ')).toBe('hello');
    });

    it('truncates to max length', () => {
        const long = 'a'.repeat(1000);
        expect(sanitizeString(long).length).toBe(500);
    });

    it('accepts custom max length', () => {
        expect(sanitizeString('hello world', 5)).toBe('hello');
    });

    it('returns empty string for non-string inputs', () => {
        expect(sanitizeString(null)).toBe('');
        expect(sanitizeString(undefined)).toBe('');
        expect(sanitizeString(123)).toBe('');
    });
});

describe('isValidUUID', () => {
    it('accepts valid UUIDs', () => {
        expect(isValidUUID('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
        expect(isValidUUID('6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe(true);
    });

    it('rejects invalid formats', () => {
        expect(isValidUUID('not-a-uuid')).toBe(false);
        expect(isValidUUID('550e8400')).toBe(false);
        expect(isValidUUID('')).toBe(false);
    });

    it('rejects null/undefined', () => {
        expect(isValidUUID(null)).toBe(false);
        expect(isValidUUID(undefined)).toBe(false);
    });

    it('trims whitespace', () => {
        expect(isValidUUID('  550e8400-e29b-41d4-a716-446655440000  ')).toBe(true);
    });
});
