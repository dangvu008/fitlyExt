# Architecture

**Analysis Date:** 2026-03-02

## Pattern Overview

**Overall:** Chrome Extension MV3 + Serverless Backend (Supabase Edge Functions)

**Key Characteristics:**
- Service Worker-based background processing (no persistent background page)
- Message-passing architecture between content scripts ↔ service worker ↔ sidebar
- Edge Functions for server-side AI processing, auth validation, and payment handling
- No build step for extension code — raw ES modules loaded via manifest
- Shadow DOM isolation attempted for content script UI injection

## Layers

**Content Scripts Layer:**
- Purpose: Inject UI onto web pages, detect clothing images, interact with page DOM
- Location: `content_scripts/`
- Contains: Image detection (3-strategy pipeline), sidebar injection, hover button injection, auth listener, Google login overlay
- Depends on: Chrome APIs, `lib/i18n.js`, `lib/icons.js`
- Used by: User-facing UI on fashion websites

**Background / Service Worker Layer:**
- Purpose: Central message router, auth management, data persistence, API orchestration
- Location: `background/`, `service_worker.js`
- Contains: Auth handlers, message routing, outfit/wardrobe management, try-on processing, payment handling, cloud sync, settings
- Depends on: `extension/config.js` (Supabase client), Chrome APIs
- Used by: Content scripts (via message passing), sidebar (via message passing)

**Sidebar UI Layer:**
- Purpose: Main application interface — try-on gallery, wardrobe, outfits, user models, settings
- Location: `sidebar/`, `sidebar/modules/`
- Contains: Gallery rendering, auth/profile management, wardrobe page, outfit management, gem purchasing, share/lookbook, event listeners
- Depends on: Background layer (via `chrome.runtime.sendMessage`), `lib/` utilities
- Used by: User directly (Chrome side panel)

**Popup Layer:**
- Purpose: Quick actions popup when clicking extension icon
- Location: `popup/`
- Contains: `popup.html`, `popup.js`, `popup.css`, `result-popup.html`
- Depends on: Background layer
- Used by: User directly

**Shared Library Layer:**
- Purpose: Shared utilities across content scripts and sidebar
- Location: `lib/`
- Contains: Supabase client bundle, i18n system, icon definitions, locale files (9 languages)
- Depends on: Nothing (base layer)
- Used by: Content scripts, sidebar, popup

**Edge Functions (Server) Layer:**
- Purpose: Server-side processing — AI try-on, auth validation, storage, payments
- Location: `supabase/functions/`
- Contains: 8 Edge Functions + shared lib with prompt engine
- Depends on: Deno runtime, Supabase Admin client, Replicate API, Polar API
- Used by: Extension background scripts (via `supabase.functions.invoke()`)

**Database Layer:**
- Purpose: Data persistence and access control
- Location: `supabase/migrations/`
- Contains: 15 SQL migrations — schema, RLS, stored functions
- Depends on: Supabase Postgres
- Used by: Edge Functions (service role), Extension (via RLS + anon key)

## Data Flow

**Virtual Try-On Flow:**
1. User selects clothing image on website (content script detects via 3-strategy pipeline)
2. Content script sends `CONTEXT_TRYON_IMAGE` message → service worker
3. Service worker opens side panel, stores pending image
4. Sidebar sends `PROCESS_TRYON` message → service worker
5. Service worker calls `process-tryon` Edge Function with images + auth token
6. Edge Function: validates auth → deducts gems → builds prompt → calls Replicate API → polls result → uploads to Storage → saves to DB → returns result URL
7. Result flows back: Edge Function → service worker → sidebar → renders image

**Authentication Flow:**
1. User clicks login (sidebar) → message to service worker
2. Service worker handles Google OAuth via `chrome.identity` OR email/password via Supabase REST
3. Tokens saved to `chrome.storage.local` via ChromeStorageAdapter
4. Auth state broadcast to all tabs via `chrome.runtime.sendMessage`
5. Supabase client auto-refreshes tokens

**Image Detection Flow (Content Scripts):**
1. `detect_fashion_page.js` — Determines if page is a fashion/e-commerce site
2. `image_detection_orchestrator.js` — Coordinates 3 strategies:
   - Strategy 1: `platform_detector.js` — Platform-specific selectors (Shopify, etc.)
   - Strategy 2: `semantic_analyzer.js` — Semantic HTML analysis
   - Strategy 3: `visual_heuristic.js` — Size/aspect ratio heuristics
3. `inject_image_hover_button.js` — Adds try-on/wardrobe buttons on detected images

**State Management:**
- Client: `chrome.storage.local` for persistence, `chrome.storage.session` for temporary data
- Server: Supabase Postgres for permanent storage
- Sync: `cloud_sync.js` handles bi-directional sync between local ↔ cloud

## Key Abstractions

**Message Routing:**
- Purpose: Central dispatcher for all inter-component communication
- File: `background/message_routing.js` — `handleMessage(message, sender)`
- Pattern: Switch on `message.type` → route to specific handler module
- 50+ message types handled

**Prompt Engine:**
- Purpose: AI prompt construction for virtual try-on
- Files: `supabase/functions/lib/prompt_engine/`
- Pattern: Pipeline architecture — InputAnalyzer → SmartRouter → PromptBuilder → PromptAssembler → Validator → FeedbackLoop
- Supports: Single item, multi-item, full outfit transfer, edit modes

**ChromeStorageAdapter:**
- Purpose: Bridge Supabase Auth persistence with Chrome Extension storage
- File: `extension/config.js`
- Pattern: Implements `getItem/setItem/removeItem` using `chrome.storage.local`

## Entry Points

**Extension Startup:**
- Location: `service_worker.js`
- Triggers: Extension install, browser launch, service worker wake
- Responsibilities: Context menus setup, message routing, auth state listener, cloud sync init

**Content Script Entry:**
- Location: `content_scripts/inject_sidebar.js` (primary)
- Triggers: Every page load (`document_idle`)
- Responsibilities: Shadow DOM container creation, sidebar injection, fashion page detection orchestration

**Edge Function Entry:**
- Location: `supabase/functions/*/index.ts` (8 functions)
- Triggers: HTTP requests via `supabase.functions.invoke()`
- Responsibilities: CORS handling, auth validation, business logic, response

## Error Handling

**Strategy:** Mixed — try-catch with console logging, custom error handler for Edge Functions

**Patterns:**
- Edge Functions: `supabase/functions/lib/error_handler.ts` — Sanitized error responses
- Background: Try-catch with `[DEBUG-*]` tagged console.error
- Content Scripts: Silent catch (avoid breaking host page)
- Gem refund on try-on failure: `handleRefundGems()` in `background/process_tryon.js`

## Cross-Cutting Concerns

**Logging:** Console-based with domain tags (`[DEBUG-BG-TRYON]`, `[DEBUG-AUTH-LOGIN]`). Toggle via `background/debug_logger.js`
**Validation:** Input sanitization in Edge Functions (`prompt_sanitizer.ts`, `image_validator.ts`), email validation in config
**Authentication:** Supabase Auth with custom Chrome storage adapter, session gate pattern
**Internationalization:** Custom i18n system with 9 locale files (`lib/locales/`), `lib/i18n.js`
**CORS:** Image proxy bypass in `background/fetch_image_proxy_bypass_cors.js`

---

*Architecture analysis: 2026-03-02*
