/**
 * File: fabric_antihallucination.test.js
 * Purpose: Verify fabric anti-hallucination rules exist in all prompt layers
 * Layer: Testing
 * Domain: Prompt Engine — Fabric Integrity
 *
 * This test ensures the prompt pipeline contains all required fabric
 * anti-hallucination guards at every layer:
 *   1. base.ts (RULE 2 + RULE 8)
 *   2. item_modules.ts (ITEM_TOP + ITEM_OUTERWEAR)
 *   3. PromptBuilder.ts (CORE block)
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const SUPABASE_LIB = resolve(
    __dirname,
    '../supabase/functions/lib/prompt_engine'
);

function readPromptFile(relPath) {
    return readFileSync(resolve(SUPABASE_LIB, relPath), 'utf-8');
}

// ── base.ts ─────────────────────────────────────────

describe('base.ts — FABRIC ANTI-HALLUCINATION', () => {
    const src = readPromptFile('prompts/base.ts');

    it('RULE 2 contains FABRIC ANTI-HALLUCINATION section', () => {
        expect(src).toContain('FABRIC ANTI-HALLUCINATION');
    });

    it('RULE 2 forbids substituting polyester for denim', () => {
        expect(src).toMatch(/smooth polyester.*NOT denim/i);
    });

    it('RULE 2 forbids substituting denim for smooth fabric', () => {
        expect(src).toMatch(/denim.*NOT smooth/i);
    });

    it('RULE 2 forbids substituting knit for cotton', () => {
        expect(src).toMatch(/knit.*NOT cotton/i);
    });

    it('RULE 8 — FABRIC TEXTURE VERIFICATION exists', () => {
        expect(src).toContain('FABRIC TEXTURE VERIFICATION');
    });

    it('RULE 8 lists common mistakes to avoid', () => {
        expect(src).toContain('Smooth jacket becoming denim');
        expect(src).toContain('Cotton shirt becoming silk');
        expect(src).toContain('Structured blazer becoming soft');
        expect(src).toContain('Nylon/polyester jacket becoming denim');
    });
});

// ── item_modules.ts ─────────────────────────────────

describe('item_modules.ts — FABRIC TEXTURE RULE', () => {
    const src = readPromptFile('prompts/item_modules.ts');

    it('ITEM_TOP has FABRIC TEXTURE RULE', () => {
        // We need to check inside the ITEM_TOP string only
        const topMatch = src.match(/ITEM_TOP:\s*`([\s\S]*?)`/);
        expect(topMatch).not.toBeNull();
        expect(topMatch[1]).toContain('FABRIC TEXTURE RULE');
    });

    it('ITEM_OUTERWEAR has FABRIC TEXTURE RULE', () => {
        const outerwearMatch = src.match(/ITEM_OUTERWEAR:\s*`([\s\S]*?)`/);
        expect(outerwearMatch).not.toBeNull();
        expect(outerwearMatch[1]).toContain('FABRIC TEXTURE RULE');
    });

    it('FABRIC TEXTURE RULE forbids denim substitution in TOP', () => {
        const topMatch = src.match(/ITEM_TOP:\s*`([\s\S]*?)`/);
        expect(topMatch[1]).toMatch(/NOT denim/i);
    });

    it('FABRIC TEXTURE RULE forbids denim substitution in OUTERWEAR', () => {
        const outerwearMatch = src.match(/ITEM_OUTERWEAR:\s*`([\s\S]*?)`/);
        expect(outerwearMatch[1]).toMatch(/NOT denim/i);
    });
});

// ── PromptBuilder.ts ─────────────────────────────────

describe('PromptBuilder.ts — GARMENT FIDELITY block', () => {
    const src = readPromptFile('PromptBuilder.ts');

    it('contains FABRIC ANTI-HALLUCINATION in CORE block', () => {
        expect(src).toContain('FABRIC ANTI-HALLUCINATION');
    });

    it('forbids substituting polyester for denim in CORE block', () => {
        expect(src).toMatch(/smooth polyester.*NOT denim/i);
    });

    it('mentions weave pattern + sheen + stiffness', () => {
        expect(src).toContain('weave pattern');
        expect(src).toContain('sheen');
        expect(src).toContain('stiffness');
    });
});
