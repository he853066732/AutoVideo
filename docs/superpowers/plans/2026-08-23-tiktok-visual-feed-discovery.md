# TikTok Visual Feed Discovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an authorized TikTok recommendation-feed discovery mode that classifies multi-frame evidence and automatically creates eligible animal-video compilations.

**Architecture:** Add a feed-specific domain beside the existing discovery adapters. The adapter emits normalized observations with local evidence frames; a rule evaluator turns observations into existing animal candidates. A compilation policy selects approved downloaded candidates and delegates rendering to the existing project renderer.

**Tech Stack:** Next.js 16 route handlers and client components, TypeScript, SQLite, Playwright Core, Node test runner, FFmpeg.

**Spec:** `docs/superpowers/specs/2026-08-23-tiktok-visual-feed-discovery-design.md`

## Global Constraints

- Keep the existing keyword, creator, YouTube, manual-import, authorization, renderer and email workflows compatible.
- Persist only normalized metadata and local evidence paths; never persist cookies or access tokens.
- Treat `owned`, `authorized`, and `licensed` as the only downloadable rights bases.
- Add tests before production code and run each new test red then green.

---

### Task 1: Feed types, validation and database persistence

**Files:**
- Modify: `lib/animal-video/types.ts`, `lib/animal-video/contracts.ts`, `lib/database.ts`, `lib/animal-video/repository.ts`
- Test: `tests/animal-feed-database.test.ts`, `tests/animal-feed-api.test.ts`

**Produces:** TikTok `recommendation` sources, visual rules, feed sessions, observations and auto-compilation rules with repository APIs.

- [ ] Write persistence and validation tests for a recommendation source, a three-frame observation and a visual rule.
- [ ] Run `npm test -- tests/animal-feed-database.test.ts tests/animal-feed-api.test.ts` and confirm the missing APIs fail.
- [ ] Add focused types, SQL migrations, mappers, repository functions and route payload parsers.
- [ ] Run the focused tests and confirm they pass.

### Task 2: Authorized feed adapter and evidence capture

**Files:**
- Create: `lib/animal-video/discovery/tiktok-feed.ts`
- Modify: `lib/animal-video/discovery/types.ts`, `lib/animal-video/discovery/index.ts`
- Test: `tests/tiktok-feed-adapter.test.ts`

**Produces:** `discoverTikTokFeed(source, dependencies)` returning normalized observations and three local evidence frames through injectable browser dependencies.

- [ ] Write adapter tests for visible-video normalization, three evidence frames, duplicate video IDs and an exhausted feed.
- [ ] Run `npm test -- tests/tiktok-feed-adapter.test.ts` and confirm the missing adapter fails.
- [ ] Implement only the adapter, frame path isolation and dependency-injected browser operations required by the tests.
- [ ] Run the focused test file and confirm it passes.

### Task 3: Rule evaluation and candidate import

**Files:**
- Create: `lib/animal-video/visual-rules.ts`
- Modify: `lib/animal-video/discovery/worker.ts`, `lib/animal-video/repository.ts`
- Test: `tests/animal-visual-rules.test.ts`, `tests/animal-feed-worker.test.ts`

**Produces:** A rule evaluator that accepts a frame classifier, rejects negative labels, requires a configurable number of matching frames, and writes matched observations to the existing candidate queue.

- [ ] Write tests for positive multi-frame consensus, negative-label rejection and imported-candidate deduplication.
- [ ] Run the two test files and confirm they fail because the evaluator and worker path do not exist.
- [ ] Implement the evaluator and route recommendation sources through it without changing keyword behavior.
- [ ] Run the focused tests and confirm they pass.

### Task 4: Automatic project selection

**Files:**
- Create: `lib/animal-video/auto-compilation.ts`
- Modify: `lib/animal-video/repository.ts`, `lib/animal-video/discovery/worker.ts`
- Test: `tests/animal-auto-compilation.test.ts`

**Produces:** A deterministic policy that chooses eligible downloaded candidates, creates an existing edit project at target count or deadline, and never creates a project below its minimum count.

- [ ] Write policy tests for target-count creation, deadline short-form creation, rights filtering and idempotency.
- [ ] Run `npm test -- tests/animal-auto-compilation.test.ts` and confirm it fails because the module is missing.
- [ ] Implement selection and project creation using existing `createAnimalEditProject`.
- [ ] Run the focused test and confirm it passes.

### Task 5: API and production UI

**Files:**
- Create: `app/api/animal-feed-sources/route.ts`, `app/api/animal-feed-sources/[id]/run/route.ts`, `app/api/animal-visual-rules/route.ts`, `app/api/animal-auto-compilation-rules/route.ts`
- Modify: `components/animal-video-studio.tsx`, `app/globals.css`
- Test: `tests/animal-feed-api.test.ts`, `tests/animal-feed-ui.test.ts`

**Produces:** A production-panel feed form, rule form, run button, session metrics, evidence cards and auto-compilation status.

- [ ] Write route and rendered-source tests for source creation, manual session run and evidence display.
- [ ] Run the test files and confirm the new routes/UI labels fail.
- [ ] Implement route handlers and a compact client panel using existing `requestJson` and snapshot refresh behavior.
- [ ] Run focused tests and confirm they pass.

### Task 6: Regression verification

**Files:**
- Modify: only files required to resolve regression failures.
- Test: `tests/*.test.ts`

- [ ] Run `npm test`.
- [ ] Run `npm run lint`.
- [ ] Run `npm run build`.
- [ ] Inspect `git diff --check` and the feature-specific diff for encoding, route and migration regressions.
