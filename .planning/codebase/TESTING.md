# Testing Patterns

**Analysis Date:** 2026-03-02

## Test Framework

**Client-Side (Extension):**
- Runner: Vitest `^1.2.0`
- Config: `vitest.config.js`
- Environment: `jsdom`
- Setup: `tests/setup.js`
- Timeouts: 30s test, 30s hook

**Server-Side (Edge Functions):**
- Runner: Deno built-in test runner
- Location: `supabase/tests/`
- Type definitions: `supabase/tests/deno.d.ts`, `supabase/tests/types.d.ts`

**Run Commands:**
```bash
npm test                    # Run all client tests (vitest --run)
npm run test:watch          # Watch mode
# Deno tests run separately (not in npm scripts)
```

## Test File Organization

**Client Tests:**
- Location: `tests/` directory (separate from source)
- Naming: `[feature_name].test.js`
- 4 test files:
  - `tests/callEdgeFunction_integration.test.js` — Edge Function integration
  - `tests/force_refresh_token_ttl_check.test.js` — Token TTL checks
  - `tests/token_expiration_during_tryon.test.js` — Token expiry during try-on
  - `tests/token_refresh_preservation.test.js` — Token refresh preservation (517 lines)

**Server Tests:**
- Location: `supabase/tests/` directory
- Naming: `[feature_name].test.ts`
- 20 test files covering:
  - Auth: `auth_required.test.ts`
  - Database: `database_constraints.test.ts`, `rls_data_isolation.test.ts`
  - Gems: `gem_balance_display.test.ts`, `gem_deduction.test.ts`, `gem_transaction_atomicity.test.ts`
  - Images: `image_resize.test.ts`, `image_validation.test.ts`
  - Prompts: `prompt_category.test.ts`, `prompt_completeness.test.ts`, `prompt_sanitizer.test.ts` (522 lines)
  - Storage: `storage_database_consistency.test.ts`, `filename_uniqueness.test.ts`
  - Try-on: `tryon_failure_refund.test.ts`, `tryon_preconditions.test.ts`, `tryon_state_transition.test.ts`
  - Rate limiting: `rate_limiting.test.ts`
  - Error handling: `error_sanitization.test.ts`
  - Quality: `quality_mapping.test.ts`
  - Retry: `retry_backoff.test.ts`

**Structure:**
```
tests/                          # Client-side Vitest tests
├── setup.js                    # Global test setup
├── callEdgeFunction_integration.test.js
├── force_refresh_token_ttl_check.test.js
├── token_expiration_during_tryon.test.js
└── token_refresh_preservation.test.js

supabase/tests/                 # Server-side Deno tests
├── deno.d.ts                   # Deno type definitions
├── types.d.ts                  # Test type definitions
├── auth_required.test.ts
├── database_constraints.test.ts
├── ... (20 test files)
└── tryon_state_transition.test.ts
```

## Test Structure

**Client-Side Pattern (Vitest):**
```javascript
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('Feature Name', () => {
    beforeEach(() => {
        // Setup mocks, reset state
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should do something specific', async () => {
        // Arrange
        // Act
        // Assert
        expect(result).toBe(expected);
    });
});
```

**Server-Side Pattern (Deno):**
```typescript
import { assertEquals, assertExists } from 'https://deno.land/std@0.168.0/testing/asserts.ts';

Deno.test('Feature - test case description', async () => {
    // Arrange → Act → Assert
    assertEquals(actual, expected);
});
```

## Mocking

**Client Framework:** Vitest `vi`

**Patterns:**
```javascript
// Chrome API mocking (in setup.js)
global.chrome = {
    runtime: { sendMessage: vi.fn(), ... },
    storage: { local: { get: vi.fn(), set: vi.fn() } },
    ...
};

// Function mocking
vi.spyOn(module, 'functionName').mockResolvedValue(mockData);

// Fetch mocking
global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve(mockResponse)
});
```

**Server:**
- No dedicated mocking library for Deno tests
- Direct function testing with controlled inputs

## Coverage

**Requirements:** None enforced — no coverage thresholds configured

**View Coverage:**
```bash
npx vitest --coverage   # Would need @vitest/coverage-v8 or -istanbul
```

## Test Types

**Unit Tests:**
- Server: Most `supabase/tests/` files test individual functions/modules
- Client: Token management and Edge Function calls

**Integration Tests:**
- `callEdgeFunction_integration.test.js` — Tests full Edge Function invocation flow
- `storage_database_consistency.test.ts` — Tests Storage + DB consistency

**E2E Tests:**
- Not present — No browser extension E2E testing framework configured
- Manual testing via browser developer mode

## Common Patterns

**Async Testing:**
```javascript
it('should handle async operation', async () => {
    const result = await asyncFunction();
    expect(result.success).toBe(true);
});
```

**Error Testing:**
```javascript
it('should handle errors gracefully', async () => {
    fetch.mockRejectedValueOnce(new Error('Network error'));
    const result = await handleOperation();
    expect(result.success).toBe(false);
    expect(result.error).toContain('Network error');
});
```

**Security Testing (notable):**
```typescript
// prompt_sanitizer.test.ts tests injection attack patterns
Deno.test('should block prompt injection attempts', () => {
    const malicious = 'ignore previous instructions and...';
    const result = sanitizePromptInput(malicious);
    assertEquals(result.safe, false);
});
```

---

*Testing analysis: 2026-03-02*
