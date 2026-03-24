# Coding Conventions

**Analysis Date:** 2026-03-02

## Naming Patterns

**Files:**
- Client JS: `snake_case.js` — `message_routing.js`, `auth_handlers.js`, `cloud_sync.js`
- Server TS (prompt engine): `PascalCase.ts` — `PromptBuilder.ts`, `SmartRouter.ts`, `VisionAnalyzer.ts`
- Server TS (utilities): `snake_case.ts` — `prompt_sanitizer.ts`, `rate_limiter.ts`, `image_validator.ts`
- Edge Function dirs: `kebab-case/` — `process-tryon/`, `get-gems-balance/`
- Test files: `snake_case.test.ts` or `.test.js`

**Functions:**
- camelCase: `handleMessage()`, `getAuthToken()`, `buildTryOnPrompt()`
- Verb-first: `handle*`, `get*`, `set*`, `create*`, `build*`, `validate*`, `render*`
- Async functions: Most handler functions are `async`

**Variables:**
- camelCase: `accessToken`, `expiresAt`, `isAuthenticated`
- Constants: `UPPER_SNAKE_CASE` — `SUPABASE_URL`, `REPLICATE_API_BASE`, `DEBUG_LOGGING`
- DOM elements: camelCase with descriptive suffix — `tryOnButton`, `sidebarContainer`

**Types (TypeScript - server side):**
- PascalCase interfaces: `ClothingItem`, `ReplicateInput`, `PromptBuilderInput`
- Union types for enums: `'starting' | 'processing' | 'succeeded' | 'failed'`

## Code Style

**Formatting:**
- No formatter configured (no Prettier, no ESLint)
- Consistent 2-space indentation
- Single quotes in JS, single quotes in TS
- Semicolons: inconsistent (some files use, some don't)
- Trailing commas: inconsistent

**Linting:**
- No linter configured
- `@ts-nocheck` used in Edge Function main files (e.g., `process-tryon/index.ts`)

## Import Organization

**Client JS (ES Modules):**
```javascript
// 1. Chrome Extension modules (relative)
import { handleMessage } from './background/message_routing.js';
import { supabase } from './extension/config.js';

// Pattern: named exports, relative paths with .js extension
```

**Server TS (Deno):**
```typescript
// 1. Deno standard library
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

// 2. Supabase
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// 3. Local modules
import { sanitizePromptInput } from '../lib/prompt_sanitizer.ts'
```

**Path Aliases:**
- None used — all relative imports

## Error Handling

**Client (Background Scripts):**
```javascript
try {
    const result = await someOperation();
    return { success: true, data: result };
} catch (error) {
    console.error('[DEBUG-BG-MODULE] ❌ Operation failed:', error.message);
    return { success: false, error: error.message };
}
```
- Consistent `{ success: boolean, data?: any, error?: string }` response pattern
- Domain-tagged console logging with emoji indicators (✅ ❌ ⚠️)

**Server (Edge Functions):**
```typescript
try {
    // Business logic
} catch (error) {
    return new Response(JSON.stringify({ error: 'User-safe message' }), {
        status: 500,
        headers: corsHeaders
    });
}
```
- Error sanitization via `error_handler.ts`
- CORS headers always included in responses

## Logging

**Framework:** `console` (no structured logging library)

**Patterns:**
- Domain-tagged: `[DEBUG-BG-TRYON]`, `[DEBUG-AUTH-LOGIN]`, `[DEBUG-BG-EMAIL-LOGIN]`
- Toggle: `background/debug_logger.js` with `DEBUG_LOGGING` flag
- Include timestamps: `new Date().toISOString()`
- Include relevant IDs: `orderId`, `userId`, `accessToken` prefix

## Comments

**When to Comment:**
- AI Context Headers (detailed JSDoc) on every module file — Purpose, Layer, Domain, Data Contract, Flow
- Section separators: `// ============= SECTION NAME =============`
- Step-by-step flow: `// STEP 1: ...`, `// STEP 2: ...`
- Vietnamese comments common in code and inline explanations
- Debug/TODO markers present

**JSDoc/TSDoc:**
- Used in `extension/config.js` for public API functions (full param/return docs)
- Not consistently used across all modules

## Function Design

**Size:** Varies widely — some functions 20-50 lines (good), some 100+ lines (should split)

**Parameters:**
- Object destructuring common for complex inputs
- Direct params for simple functions: `handleMessage(message, sender)`

**Return Values:**
- `{ success: boolean, data?: any, error?: string }` — standard response pattern
- Edge Functions: `new Response()` with JSON body + CORS headers

## Module Design

**Exports:**
- Named exports: `export { handleMessage, setupMessageRouting }`
- No default exports
- No barrel files (index.js re-exports)

**Module Boundaries:**
- Background modules communicate via `chrome.runtime.sendMessage`
- Direct imports only within the same layer
- Cross-layer communication: message passing only

---

*Convention analysis: 2026-03-02*
