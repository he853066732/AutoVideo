# Animal Video Discovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.

**Goal:** Add review-gated, scheduled animal-video discovery for YouTube, TikTok, 抖音, and 小红书 without changing the existing manual import, approved-only download, editing, or email flows.

**Architecture:** A YouTube Data API adapter discovers public metadata. A separate user-owned browser-session adapter reads visible cards from configured TikTok、抖音、小红书 search or creator pages; adapters return data only. Repository code deduplicates and queues candidates, while the existing download worker remains isolated.

**Tech Stack:** Next.js 16 Node route handlers, TypeScript, Node SQLite, Playwright Core, Node test runner with tsx.

**Spec:** docs/superpowers/specs/2026-08-22-animal-video-discovery-design.md

## Global Constraints

- Only youtube, tiktok, douyin, xiaohongshu sources and HTTPS video URLs are accepted.
- YouTube API is discovery-only: never download, cache, or persist audiovisual content.
- Browser discovery reads user-visible rendered DOM only: no hidden APIs, interception, credential persistence, CAPTCHA/DRM bypass, or automatic retry after an anti-automation response.
- Newly discovered candidates are non-downloadable until reviewed as owned, authorized, or licensed.
- Browser profiles are stored only in data/discovery-browser-profiles/; do not log cookies, request headers, or secrets.

---

### Task 1: Discovery types, database and repository

**Files:**
- Modify: lib/animal-video/types.ts
- Modify: lib/database.ts
- Modify: lib/animal-video/repository.ts
- Test: tests/animal-discovery-database.test.ts

**Interfaces:**
- Produce AnimalDiscoverySource, AnimalDiscoveryRun, AnimalDiscoverySnapshot.
- Produce createAnimalDiscoverySource(input), listAnimalDiscoverySources(), getAnimalDiscoverySource(id), claimNextAnimalDiscoverySource(), startAnimalDiscoveryRun(sourceId), finishAnimalDiscoveryRun(id, result), and importDiscoveredAnimalCandidates(source, items).
- Add discoverySources and discoveryRuns to AnimalDashboardSnapshot.

- [ ] Step 1 — Write a failing test that creates a YouTube keyword source, imports one youtu.be URL item, imports it again, and asserts inserted 1, duplicates 1, status discovered_pending, and rightsBasis unknown.
- [ ] Step 2 — Run npm.cmd test -- tests/animal-discovery-database.test.ts; confirm it fails because the discovery repository APIs do not exist.
- [ ] Step 3 — Add animal_discovery_sources and animal_discovery_runs, migrate nullable discovery fields onto animal_media_candidates, and implement the stated repository functions. Duplicate discovery must update only discovery metadata/counts, never rights fields.
- [ ] Step 4 — Re-run the focused test; confirm pass.
- [ ] Step 5 — Commit with feat: persist animal discovery sources.

### Task 2: Pure discovery adapters

**Files:**
- Create: lib/animal-video/discovery/types.ts
- Create: lib/animal-video/discovery/youtube.ts
- Create: lib/animal-video/discovery/browser.ts
- Create: lib/animal-video/discovery/index.ts
- Test: tests/animal-discovery-adapters.test.ts

**Interfaces:**
- discoverAnimalVideos(source, dependencies?) returns Promise of items plus optional nextCursor.
- discoverYouTubeVideos(source, { fetch })
- discoverBrowserVideos(source, { loadPage? })

- [ ] Step 1 — Write a failing YouTube mapping test with one mocked search.list response; assert canonical www.youtube.com/watch URL. Write a browser fixture test that ignores hidden/noise links and returns only a visible TikTok video URL.
- [ ] Step 2 — Run npm.cmd test -- tests/animal-discovery-adapters.test.ts; confirm missing-adapter failure.
- [ ] Step 3 — Implement data-only adapters. YouTube uses part=snippet, type=video, safeSearch=strict, page size 1–20, and YOUTUBE_DATA_API_KEY. Browser sources use a supplied creator URL or platform search URL, persistent profile, and explicit visible anchor/card extraction. Missing login, CAPTCHA, or anti-bot text throws DiscoveryActionRequiredError.
- [ ] Step 4 — Re-run focused adapter tests; confirm pass.
- [ ] Step 5 — Commit with feat: add animal discovery adapters.

### Task 3: Worker and scheduler command

**Files:**
- Create: lib/animal-video/discovery/worker.ts
- Create: scripts/animal-discovery.ts
- Modify: package.json
- Test: tests/animal-discovery-worker.test.ts

**Interfaces:**
- runAnimalDiscoverySource(sourceId, dependencies?)
- runNextAnimalDiscovery(dependencies?)
- Add npm.cmd run animal:discover and optional --source <id>.

- [ ] Step 1 — Write a failing test asserting a normal run imports data and that DiscoveryActionRequiredError("需要登录") pauses the source with a 24-hour next-run time.
- [ ] Step 2 — Run npm.cmd test -- tests/animal-discovery-worker.test.ts; confirm missing-worker failure.
- [ ] Step 3 — Claim one due source transactionally, execute adapter, store result counts/cursor, classify action-required failures as paused, and classify temporary errors as failed with exponential retry. Do not log sensitive inputs.
- [ ] Step 4 — Re-run focused worker tests; confirm pass.
- [ ] Step 5 — Commit with feat: run scheduled animal discovery.

### Task 4: API routes and contracts

**Files:**
- Create: app/api/animal-discovery-sources/route.ts
- Create: app/api/animal-discovery-sources/[id]/run/route.ts
- Modify: lib/animal-video/contracts.ts
- Test: tests/animal-discovery-api.test.ts

**Interfaces:**
- GET /api/animal-discovery-sources
- POST /api/animal-discovery-sources
- POST /api/animal-discovery-sources/:id/run

- [ ] Step 1 — Write failing route tests for invalid platform (400), valid source creation (201), source listing (200), and manual run response.
- [ ] Step 2 — Run npm.cmd test -- tests/animal-discovery-api.test.ts; confirm missing-route failure.
- [ ] Step 3 — Add Node dynamic route handlers and parsers. Enforce query length ≤240, interval 15–1440 minutes, and result count 1–20. Never accept browser profile paths or cookies from the client.
- [ ] Step 4 — Re-run route tests; confirm pass.
- [ ] Step 5 — Commit with feat: expose animal discovery controls.

### Task 5: Studio UI and operator documentation

**Files:**
- Modify: components/animal-video-studio.tsx
- Modify: app/globals.css
- Modify: .env.example
- Modify: README.md
- Test: tests/animal-ui.test.ts

**Interfaces:**
- Production UI creates a source, lists its status/last result, can request an immediate scan, and labels discovered candidates.
- Document optional YOUTUBE_DATA_API_KEY and animal:discover.

- [ ] Step 1 — Write a failing UI assertion that the production studio contains 自动发现, the source form, and a discovered-candidate label.
- [ ] Step 2 — Run npm.cmd test -- tests/animal-ui.test.ts; confirm the assertion fails.
- [ ] Step 3 — Add minimal accessible controls for platform, keyword/creator page, interval, status, last error, and 立即扫描; preserve manual import cards and actions.
- [ ] Step 4 — Re-run UI test; confirm pass.
- [ ] Step 5 — Commit with feat: manage animal discovery sources in studio.

### Task 6: Full verification

**Files:** Modify only to correct a failing verification result.

- [ ] Step 1 — Run npm.cmd test.
- [ ] Step 2 — Run npm.cmd run lint.
- [ ] Step 3 — Run npm.cmd run build.
- [ ] Step 4 — Run git status --short and git log --oneline -6, then report exact results.
