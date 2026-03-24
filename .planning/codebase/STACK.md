# Technology Stack

**Analysis Date:** 2026-03-02

## Languages

**Primary:**
- JavaScript (ES2022+, ES Modules) - Extension frontend, background scripts, content scripts, sidebar UI
- TypeScript - Supabase Edge Functions (`supabase/functions/`)

**Secondary:**
- HTML/CSS - Popup UI, sidebar UI, auth callback
- SQL - Database migrations (`supabase/migrations/`)

## Runtime

**Client (Extension):**
- Chrome Extension Manifest V3
- Chrome APIs: `chrome.runtime`, `chrome.storage`, `chrome.sidePanel`, `chrome.contextMenus`, `chrome.identity`, `chrome.alarms`, `chrome.notifications`, `chrome.windows`
- Service Worker (background) — `service_worker.js`
- Content Scripts injected on `<all_urls>`

**Server (Edge Functions):**
- Deno runtime (Supabase Edge Functions)
- `https://deno.land/std@0.168.0/http/server.ts`

**Package Manager:**
- npm
- Lockfile: present (via monorepo parent)

## Frameworks

**Core:**
- No UI framework — Vanilla JS + DOM manipulation
- Supabase JS Client `@supabase/supabase-js@^2.97.0` — Auth, DB, Storage, Edge Functions

**Testing:**
- Vitest `^1.2.0` — Client-side unit tests (jsdom environment)
- Deno built-in test runner — Edge Function/server-side tests (`supabase/tests/`)

**Build/Dev:**
- esbuild — Used only for bundling Supabase JS client (`npm run build:vendor`)
- No build step for extension code (raw JS loaded directly by manifest)

## Key Dependencies

**Critical:**
- `@supabase/supabase-js@^2.97.0` — Core backend integration (auth, database, storage, edge functions)
- Bundled as `lib/supabase.min.js` via esbuild for extension use

**Dev:**
- `vitest@^1.2.0` — Test runner
- `@vitest/ui@^1.2.0` — Test UI
- `jsdom@^28.1.0` — DOM simulation for tests

## Configuration

**Environment:**
- `.env` file present — contains API keys (Supabase, Replicate, etc.)
- `extension/config.js` — Hardcoded Supabase URL + anon key, creates singleton client
- `background/ENVIRONMENT_CONFIG.js` — Environment detection (local/preview/production)

**Build:**
- `vitest.config.js` — Test configuration
- `manifest.json` — Chrome Extension manifest (MV3)
- No TypeScript config for client code (raw JS)

## Platform Requirements

**Development:**
- Chrome/Brave browser with Developer Mode enabled
- Node.js for running tests and building vendor bundle
- Supabase CLI for Edge Function development
- Deno for Edge Function testing

**Production:**
- Chrome Web Store / Brave extension sideloading
- Supabase hosted platform (Edge Functions, Postgres, Auth, Storage)
- Replicate API (AI model hosting)
- Polar (payment processing)

---

*Stack analysis: 2026-03-02*
