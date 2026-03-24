# Codebase Concerns

**Analysis Date:** 2026-03-02

## Tech Debt

**Oversized Files:**
- Issue: Several files exceed 500+ lines, with some over 1000 lines
- Files:
  - `content_scripts/inject_sidebar.js` (1434 lines) — Sidebar injection + UI rendering in one massive file
  - `sidebar/modules/manage_auth_and_profile.js` (1335 lines) — Auth + profile in one file
  - `sidebar/modules/handle_result_actions.js` (1033 lines) — Result actions monolith
  - `supabase/functions/process-tryon/index.ts` (1002 lines) — Entire try-on pipeline in one file
  - `content_scripts/inject_image_hover_button.js` (985 lines) — Hover button logic
  - `sidebar/modules/validate_clothing_image_quality.js` (908 lines) — Validation logic
- Impact: Hard to maintain, test, and reason about. High coupling within files.
- Fix approach: Split into focused modules per domain responsibility

**Debug Logging Left On:**
- Issue: `DEBUG_LOGGING = true` permanently enabled in `background/debug_logger.js`
- Files: `background/debug_logger.js:13`
- Impact: Performance overhead, console noise in production, potential info leak
- Fix approach: Set to `false` for production, or use build-time flag

**`@ts-nocheck` in Edge Functions:**
- Issue: TypeScript checking disabled in main Edge Function files
- Files: `supabase/functions/process-tryon/index.ts` (line 7)
- Impact: Type errors not caught at compile time, reduces TypeScript's value
- Fix approach: Remove `@ts-nocheck`, define proper types, fix type errors

**Duplicated Prompt Building Logic:**
- Issue: `process-tryon/index.ts` contains ~250 lines of prompt building code that overlaps with `supabase/functions/lib/prompt_engine/`
- Files: `process-tryon/index.ts` (lines 177-445), `lib/prompt_engine/PromptBuilder.ts`
- Impact: Two sources of truth for prompt construction — drift risk
- Fix approach: Consolidate into prompt_engine, remove inline prompt builder from process-tryon

## Known Bugs

**Excessive Debug Logging in Auth:**
- Symptoms: Auth flow logs sensitive token prefixes to console
- Files: `background/auth_handlers.js:120-121`, `background/auth_email.js:51-153`
- Trigger: Any login attempt
- Workaround: Logs contain truncated tokens, not full values, but still security concern

## Security Considerations

**Hardcoded Supabase Anon Key:**
- Risk: Anon key visible in source code (`extension/config.js:47`)
- Files: `extension/config.js`
- Current mitigation: Anon key is designed to be public (Supabase Docs), RLS enforces access
- Recommendations: This is acceptable pattern for browser extensions. RLS policies are the real security layer — verify they're comprehensive.

**Token Logging:**
- Risk: Access token prefixes logged to console during auth
- Files: `background/auth_handlers.js:120-121`
- Current mitigation: Only first 20-30 chars logged
- Recommendations: Remove token logging entirely in production. Use opaque identifiers.

**Prompt Injection Defense:**
- Risk: User-supplied prompts could manipulate AI behavior
- Files: `supabase/functions/lib/prompt_sanitizer.ts` (449 lines)
- Current mitigation: Comprehensive sanitizer with pattern matching, blocklists
- Recommendations: Good coverage — keep updating patterns. 22 test cases in `prompt_sanitizer.test.ts`

**Rate Limiting:**
- Risk: API abuse without rate limits
- Files: `supabase/functions/lib/rate_limiter.ts`
- Current mitigation: Rate limiter implemented and tested
- Recommendations: Verify limits are enforced on all endpoints

## Performance Bottlenecks

**Large Content Script Bundle:**
- Problem: 18 JS files injected into every page via content scripts
- Files: `manifest.json` → `content_scripts[0].js[]`
- Cause: All scripts load on every page, even non-fashion sites
- Improvement path: Lazy-load detection strategies. Only inject full pipeline on detected fashion pages.

**Image Processing on Client:**
- Problem: Image compression and validation happen in background script
- Files: `background/image_compressor.js`, `sidebar/modules/validate_clothing_image_quality.js`
- Cause: Large images processed in service worker context
- Improvement path: Use OffscreenDocument API for heavy image processing

**Polling for Try-On Results:**
- Problem: Client polls Edge Function for Replicate prediction status
- Files: `supabase/functions/process-tryon/index.ts` → `pollReplicatePrediction()`
- Cause: Replicate API requires polling (no webhook for predictions)
- Improvement path: Edge Function already handles polling server-side (good). Consider Supabase Realtime for client notification.

## Fragile Areas

**Message Routing:**
- Files: `background/message_routing.js`, `service_worker.js`
- Why fragile: 50+ message types in giant switch statement. No type safety. String-based routing.
- Safe modification: Add new cases at end. Test with specific message types.
- Test coverage: Not directly tested

**Content Script Injection:**
- Files: `content_scripts/inject_sidebar.js` (1434 lines)
- Why fragile: Shadow DOM creation, event listeners, cross-origin messaging all in one file
- Safe modification: Changes can break sidebar rendering on specific sites
- Test coverage: None (no content script tests)

**Auth Token Lifecycle:**
- Files: `extension/config.js`, `background/auth_state_manager.js`, `background/session_ready_gate.js`
- Why fragile: Complex token refresh flow spanning 3+ files. Edge cases with expired tokens during try-on.
- Safe modification: Has dedicated tests (`tests/token_*.test.js`) — run before changes
- Test coverage: 4 dedicated test files (good)

## Scaling Limits

**Chrome Storage:**
- Current capacity: `chrome.storage.local` has 10MB limit (unpacked extension)
- Limit: Image-heavy wardrobe data can hit limit
- Scaling path: IndexedDB for images (already partially used — `image_cache_db.js`). Move bulk data to Supabase.

**Edge Function Cold Start:**
- Current capacity: ~1-3s cold start
- Limit: User experience on first try-on request
- Scaling path: Keep functions warm with ping, or use Supabase's regional deployment

## Dependencies at Risk

**Replicate API:**
- Risk: Single AI provider dependency. Model (`google/gemini-2.5-flash-image`) could be deprecated
- Impact: Core try-on feature breaks entirely
- Migration plan: Abstract Replicate calls behind interface. Consider multi-provider support.

**Polar Payments:**
- Risk: Relatively newer payment platform compared to Stripe
- Impact: Payment processing fails
- Migration plan: Already migrated from Stripe → Polar. Keep Stripe migration path documented.

## Missing Critical Features

**CI/CD Pipeline:**
- Problem: No automated testing or deployment pipeline
- Blocks: Automated quality checks, deployment confidence

**E2E Testing:**
- Problem: No browser extension E2E tests
- Blocks: Confidence in cross-site compatibility, regression detection

**Error Monitoring:**
- Problem: No production error tracking (Sentry, etc.)
- Blocks: Visibility into production issues, crash reporting

**Bundle Analysis:**
- Problem: No analysis of content script injection size/performance
- Blocks: Understanding performance impact on host pages

## Test Coverage Gaps

**Content Scripts (0% coverage):**
- What's not tested: All 8 content scripts + 3 strategies
- Files: `content_scripts/*.js`, `content_scripts/strategies/*.js`
- Risk: Image detection regression, sidebar injection failures on specific sites
- Priority: HIGH — these are the user-facing entry point

**Sidebar Modules (0% coverage):**
- What's not tested: All 16 sidebar modules
- Files: `sidebar/modules/*.js`
- Risk: UI interaction bugs, state management issues
- Priority: MEDIUM — manual testing catches most issues

**Background Modules (low coverage):**
- What's not tested: Most background handlers except auth tokens
- Files: `background/*.js` (except token-related ones)
- Risk: Message routing errors, data sync issues, outfit management bugs
- Priority: MEDIUM

**Prompt Engine (partial coverage):**
- What's tested: `ConflictResolver.test.ts`, `MultiPassPlanner.test.ts`
- What's NOT tested: `PromptBuilder.ts`, `SmartRouter.ts`, `Pipeline.ts`, `InputAnalyzer.ts`, `VisionAnalyzer.ts`, `Validator.ts`, `FeedbackLoop.ts`, `PromptAssembler.ts`
- Risk: Prompt regression affecting try-on quality
- Priority: HIGH — prompt quality directly impacts product value

---

*Concerns audit: 2026-03-02*
