# External Integrations

**Analysis Date:** 2026-03-02

## APIs & External Services

**AI / Machine Learning:**
- Replicate API — Virtual try-on image generation
  - Model: `google/gemini-2.5-flash-image`
  - SDK/Client: Direct REST API calls (`supabase/functions/lib/replicate_client.ts`)
  - Auth: `REPLICATE_API_TOKEN` env var
  - Flow: Create prediction → Poll status → Extract result URL
  - Rate limiting: Custom rate limiter (`supabase/functions/lib/rate_limiter.ts`)

**Payments:**
- Polar — Gem purchasing / subscription checkout
  - SDK/Client: Direct REST API calls
  - Edge Functions: `create-polar-checkout/index.ts`, `polar-webhook/index.ts`
  - Auth: `POLAR_API_KEY` env var
  - Webhook: Handles payment confirmation events
  - Note: Migrated from Stripe (migration `009_migrate_stripe_to_polar.sql`)

## Data Storage

**Database:**
- Supabase Postgres
  - Connection: Via Supabase JS client (`@supabase/supabase-js`)
  - ORM: None — Direct Supabase client queries
  - Tables: user profiles, wardrobe items, saved outfits, try-on history, gem transactions, gem packages
  - RLS: Enabled — policies defined in `003_rls_policies.sql`
  - Functions: Gem deduction/refund (`002_create_functions.sql`, `015_add_gem_transaction_functions.sql`)
  - Migrations: 15 SQL migrations in `supabase/migrations/`

**File Storage:**
- Supabase Storage — User photos, try-on results, wardrobe images
  - Setup: `004_storage_setup.sql`
  - Upload helper: `supabase/functions/lib/storage_uploader.ts`
  - Client-side: IndexedDB image cache (`sidebar/image_cache_db.js`)

**Caching:**
- Chrome `chrome.storage.local` — Auth tokens, settings, outfit data, wardrobe
- Chrome `chrome.storage.session` — Temporary context menu image data
- IndexedDB — Image binary cache (`sidebar/image_cache_db.js`)
- Server-side: Cache key generation for try-on deduplication (`generateCacheKey()`)

## Authentication & Identity

**Auth Provider:**
- Supabase Auth
  - Google OAuth — `background/auth_social.js`, `background/auth_handlers.js`
  - Email/Password — `background/auth_email.js`
  - Custom Chrome Storage Adapter — `extension/config.js` (ChromeStorageAdapter)
  - Auth state management: `background/auth_state_manager.js`
  - Session gate: `background/session_ready_gate.js`
  - Token refresh: Automatic via Supabase + manual force refresh
  - Auth listener (content script): `content_scripts/auth_listener.js`

## Monitoring & Observability

**Error Tracking:**
- None (no Sentry, Bugsnag, etc.)
- Custom error handler: `supabase/functions/lib/error_handler.ts`

**Logs:**
- `console.log/error/warn` with domain-tagged prefixes: `[DEBUG-BG-TRYON]`, `[DEBUG-AUTH-LOGIN]`, etc.
- Debug logger utility: `background/debug_logger.js` (toggle via `DEBUG_LOGGING` flag — currently ON)

## CI/CD & Deployment

**Hosting:**
- Chrome Web Store (extension)
- Supabase Platform (Edge Functions, DB, Auth, Storage)

**CI Pipeline:**
- None detected (no `.github/workflows/`, no CI config)

## Environment Configuration

**Required env vars (Edge Functions):**
- `SUPABASE_URL` — Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` — Service role key for server-side operations
- `REPLICATE_API_TOKEN` — Replicate API access
- `POLAR_API_KEY` — Polar payment processing
- `GEMINI_API_KEY` — Google Gemini API (for vision analysis)

**Client-side config:**
- Hardcoded in `extension/config.js`: Supabase URL + anon key
- Environment detection: `background/ENVIRONMENT_CONFIG.js`

## Webhooks & Callbacks

**Incoming:**
- `polar-webhook/index.ts` — Polar payment webhook handler
- `auth_callback.html` / `auth_callback.js` — OAuth callback handler

**Outgoing:**
- Replicate API predictions (create + poll)
- Polar checkout session creation
- Supabase Edge Function invocations from extension client

## Cloud Sync

- `background/cloud_sync.js` — Bi-directional sync of outfits/wardrobe between local storage and Supabase
- Auto-sync on auth state change (SIGNED_IN triggers sync)
- Periodic auto-sync via `chrome.alarms`

---

*Integration audit: 2026-03-02*
