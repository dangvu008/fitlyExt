# Codebase Structure

**Analysis Date:** 2026-03-02

## Directory Layout

```
extension/
├── .agents/                # AI agent workflows (debug helpers)
├── .planning/              # GSD planning documents (this directory)
├── assets/                 # Static assets
├── background/             # Service worker modules (24 files)
├── content_scripts/        # Content scripts injected into pages (11 files)
│   └── strategies/         # Image detection strategies
├── extension/              # Core config
├── icons/                  # Extension icons (16, 48, 128px)
├── lib/                    # Shared libraries
│   └── locales/            # i18n locale files (9 languages)
├── popup/                  # Popup UI (4 files)
├── sidebar/                # Sidebar UI (main app interface)
│   └── modules/            # Sidebar feature modules (16 files)
├── supabase/               # Backend
│   ├── functions/          # Edge Functions (8 endpoints)
│   │   └── lib/            # Shared server libraries
│   │       └── prompt_engine/  # AI prompt pipeline
│   │           └── prompts/    # Prompt templates
│   ├── migrations/         # SQL migrations (15 files)
│   └── tests/              # Deno test suites (20 files)
├── tests/                  # Client-side Vitest tests (4 test files)
├── manifest.json           # Chrome Extension manifest (MV3)
├── service_worker.js       # Extension entry point
├── vitest.config.js        # Test config
└── package.json            # npm dependencies
```

## Directory Purposes

**`background/`** — Service Worker Modules
- Purpose: All background processing — auth, data management, message routing
- Contains: 24 JS modules, each handling a specific domain
- Key files:
  - `message_routing.js` — Central message dispatcher (285 lines)
  - `auth_handlers.js` — Google OAuth flow (532 lines)
  - `auth_email.js` — Email login flow
  - `process_tryon.js` — Try-on request orchestration (605 lines)
  - `outfit_manager.js` — Outfit CRUD (643 lines)
  - `user_model_manager.js` — User photo models (763 lines)
  - `wardrobe_manager.js` — Wardrobe operations
  - `cloud_sync.js` — Local ↔ cloud sync
  - `payment_handlers.js` — Gem purchase/balance

**`content_scripts/`** — Page Injection
- Purpose: UI injection and image detection on web pages
- Contains: 8 JS files + 1 CSS + 3 strategy files
- Key files:
  - `inject_sidebar.js` — Shadow DOM sidebar injection (1434 lines ⚠️ largest file)
  - `inject_image_hover_button.js` — Floating try-on/wardrobe buttons (985 lines)
  - `image_detection_orchestrator.js` — Coordinates detection strategies
  - `detect_fashion_page.js` — Fashion page classifier (608 lines)
  - `strategies/platform_detector.js` — Shopify/platform-specific detection
  - `strategies/semantic_analyzer.js` — HTML semantic analysis
  - `strategies/visual_heuristic.js` — Image size/ratio heuristics

**`sidebar/`** — Main Application UI
- Purpose: Side panel with full app experience
- Contains: `index.html`, `sidebar.js`, `sidebar.css`, utility files, 16 modules
- Key files:
  - `sidebar.js` — Main initialization
  - `modules/manage_auth_and_profile.js` — Auth UI (1335 lines)
  - `modules/handle_result_actions.js` — Try-on result actions (1033 lines)
  - `modules/validate_clothing_image_quality.js` — Image quality checks (908 lines)
  - `modules/manage_all_outfits_page.js` — Outfit gallery (779 lines)
  - `modules/manage_wardrobe_page.js` — Wardrobe view
  - `modules/purchase_gems_handler.js` — Gem purchasing
  - `modules/confirm_dialog.js` — Confirmation modal
  - `gems_service.js` — Gem balance tracking
  - `wardrobe_manager.js` — Wardrobe operations
  - `image_cache_db.js` — IndexedDB image caching
  - `history_manager.js` — Try-on history

**`supabase/functions/`** — Edge Functions
- Purpose: Server-side API endpoints
- Contains: 8 Edge Functions + shared lib
- Key files:
  - `process-tryon/index.ts` — Main try-on endpoint (1002 lines ⚠️)
  - `upload-image/index.ts` — Image upload handler
  - `add-wardrobe-with-quota/index.ts` — Wardrobe with quota check
  - `create-polar-checkout/index.ts` — Payment checkout
  - `polar-webhook/index.ts` — Payment webhook
  - `get-gems-balance/index.ts` — Balance query
  - `get-tryon-status/index.ts` — Status polling
  - `get-user-profile/index.ts` — Profile retrieval

**`supabase/functions/lib/`** — Shared Server Libraries
- Purpose: Shared utilities for Edge Functions
- Key files:
  - `prompt_engine/` — 4-tier prompt pipeline (12 files)
  - `prompt_sanitizer.ts` — Anti-injection defense (449 lines)
  - `image_resizer.ts` — Image optimization
  - `image_validator.ts` — Image format/size validation
  - `replicate_client.ts` — Replicate API wrapper
  - `rate_limiter.ts` — Request rate limiting
  - `retry_helper.ts` — Retry with backoff
  - `error_handler.ts` — Sanitized error responses
  - `storage_uploader.ts` — Supabase Storage helper

**`lib/`** — Shared Client Libraries
- Purpose: Shared across content scripts and sidebar
- Key files:
  - `supabase.min.js` — Bundled Supabase client (built via esbuild)
  - `i18n.js` — Internationalization helper
  - `icons.js` — SVG icon definitions
  - `locales/` — 9 language files (en, vi, ja, ko, zh, th, id, es, fr)

## Naming Conventions

**Files:**
- `snake_case.js` for all JS modules (e.g., `message_routing.js`, `auth_handlers.js`)
- `kebab-case/` for Edge Function directories (e.g., `process-tryon/`, `get-gems-balance/`)
- `PascalCase.ts` for prompt engine classes (e.g., `PromptBuilder.ts`, `SmartRouter.ts`)
- `snake_case.test.ts` / `.test.js` for test files

**Directories:**
- `snake_case` for most directories
- `kebab-case` for Edge Function dirs (Supabase convention)

## Where to Add New Code

**New Background Feature:**
- Primary code: `background/[feature_name].js`
- Register in: `background/message_routing.js` (add message handler)
- Import in: `service_worker.js` if needed

**New Sidebar Module:**
- Implementation: `sidebar/modules/[module_name].js`
- Import in: `sidebar/index.html` (script tag)
- Wire up in: `sidebar/sidebar.js`

**New Content Script:**
- Implementation: `content_scripts/[script_name].js`
- Register in: `manifest.json` → `content_scripts[0].js[]`

**New Edge Function:**
- Implementation: `supabase/functions/[function-name]/index.ts`
- Tests: `supabase/tests/[test_name].test.ts`
- Deploy: `supabase functions deploy [function-name]`

**New Prompt Module:**
- Implementation: `supabase/functions/lib/prompt_engine/[ModuleName].ts`
- Prompts: `supabase/functions/lib/prompt_engine/prompts/[module].ts`

**Shared Utilities:**
- Client: `lib/[utility_name].js`
- Server: `supabase/functions/lib/[utility_name].ts`

## Special Directories

**`node_modules/`:**
- Purpose: npm dependencies (only `@supabase/supabase-js` + test deps)
- Generated: Yes
- Committed: No

**`supabase/.temp/`:**
- Purpose: Supabase CLI temporary files
- Generated: Yes
- Committed: No

**`.agents/`:**
- Purpose: AI agent workflow definitions (debug helpers)
- Generated: Manually created
- Committed: Yes

---

*Structure analysis: 2026-03-02*
