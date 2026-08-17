# PTT Source Pagination Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render long PTT source posts as multiple readable full-frame pages instead of shrinking the entire post into one tiny image.

**Architecture:** Add a PTT source-page HTML builder and a Playwright-backed line paginator to `lib/renderer.ts`. Each video variant renders its own source pages, assigns each page a reading duration, then places all source pages before existing comment pages while preserving the five-minute global limit.

**Tech Stack:** TypeScript, Playwright/Chromium, FFmpeg concat timelines, Node.js test runner.

## Global Constraints

- Landscape source body baseline is 36px and portrait baseline is 42px.
- Short posts remain one page and may grow to the existing 50px/52px maximum.
- The first page shows author and title; continuation pages contain only source body text.
- Preserve original text order, newlines, masking, first-frame covers, and the 300-second maximum.
- Do not change X rendering or comment pagination.
- Do not commit or push the existing untracked workspace.

---

### Task 1: Browser-measured PTT source pagination

**Files:**
- Modify: `tests/renderer-layout.test.ts`
- Modify: `lib/renderer.ts`

**Interfaces:**
- Produces: `buildPttSourcePageHtml(candidate, bodyText, screening, layout, showHeader, bodyFontSize)`.
- Produces: `paginatePttSourceForLayout(page, candidate, screening, layout): Promise<string[]>`.
- Extends: `fitPttSourceFrame(page, maximumBodyFontSize, minimumBodyFontSize?)` without breaking two-argument callers.

- [ ] **Step 1: Add failing browser tests**

Add tests that construct an 80-line PTT fixture and assert:

```ts
const pages = await paginatePttSourceForLayout(page, longCandidate, screening, VIDEO_LAYOUTS.landscape);
assert.ok(pages.length > 1);
assert.equal(pages.join(""), longCandidate.originalText.trim());
```

Render every returned page through `buildPttSourcePageHtml`; assert `.source-card` does not overflow and computed landscape body font is at least `36`. Add the corresponding portrait assertion for `42`, plus a short-post assertion that returns one page. Assert only the first HTML page contains `.codex-post-title`.

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```powershell
node --import tsx --test tests/renderer-layout.test.ts
```

Expected: imports or assertions fail because the source paginator and page builder do not exist.

- [ ] **Step 3: Implement the source-page builder and paginator**

Add layout constants:

```ts
const PTT_SOURCE_BODY_BASE_SIZE = { landscape: 36, portrait: 42 } as const;
const PTT_SOURCE_BODY_MAX_SIZE = { landscape: 50, portrait: 52 } as const;
```

Build a `#main-content` page using existing `renderMaskedText` and `SENSITIVE_MASK_CSS`. Split the normalized body into newline-preserving units, greedily measure proposed pages at the baseline size, and open a new page when `scrollHeight > clientHeight`. If a single unit cannot fit on an empty page, binary-search the largest Unicode-safe prefix that fits and continue with its remainder. Never return an empty page.

- [ ] **Step 4: Run the focused test and verify GREEN**

Run:

```powershell
node --import tsx --test tests/renderer-layout.test.ts
```

Expected: all renderer layout tests pass.

---

### Task 2: Multi-source-page timing and FFmpeg timeline

**Files:**
- Modify: `tests/scoring.test.ts`
- Modify: `lib/video-timeline.ts`
- Modify: `lib/renderer.ts`

**Interfaces:**
- Produces: `distributePageDuration(preferredPageSeconds: number[], limitedTotalSeconds: number): number[]`.
- Consumes: source text pages from Task 1.

- [ ] **Step 1: Add a failing duration-distribution test**

Add literal expectations proving proportional allocation and exact total preservation within floating-point tolerance:

```ts
const distributed = distributePageDuration([10, 20, 30], 30);
assert.deepEqual(distributed, [5, 10, 15]);
assert.equal(distributePageDuration([], 20).length, 0);
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```powershell
node --import tsx --test tests/scoring.test.ts
```

Expected: the new export is missing.

- [ ] **Step 3: Implement timing and timeline integration**

Normalize negative durations to zero, scale by `limitedTotalSeconds / preferredTotal`, and return zeroes if the preferred total is zero. In each render variant, store `sourcePageTexts`, `sourceImagePaths`, and `sourcePageDurations`. Calculate reading duration separately per source page, pass their sum into `limitVideoPageDurations`, distribute the limited source total back across the pages, and emit every source image/duration pair before comment entries in the concat timeline.

- [ ] **Step 4: Run focused renderer and timeline tests**

Run:

```powershell
node --import tsx --test tests/scoring.test.ts tests/renderer-layout.test.ts
```

Expected: all focused tests pass.

---

### Task 3: Render integration and real-problem verification

**Files:**
- Modify: `lib/renderer.ts`
- Verify: `public/generated/8004a532-2950-4609-946a-84a49ff7e574/`

**Interfaces:**
- Keeps existing public outputs: `poster.png`, `video.mp4`, `poster-vertical.png`, and `video-vertical.mp4`.
- Adds diagnostic source continuation PNG files inside the candidate generated directory.

- [ ] **Step 1: Render PTT pages into variant artifacts**

For PTT variants, call `paginatePttSourceForLayout`, render each page at its baseline size, and allow `fitPttSourceFrame` to grow only when the post has one page. Use the first rendered source page as the poster and keep continuation images for the concat timeline. Retain the existing capture/fallback path for X.

- [ ] **Step 2: Re-render the reported candidate**

Run `renderCandidate("8004a532-2950-4609-946a-84a49ff7e574")`, then restore its pre-test `emailed` candidate status so historical delivery state remains accurate.

- [ ] **Step 3: Inspect generated visuals and timeline**

Open the new landscape and portrait posters plus at least one continuation page. Confirm the landscape body is not 10px, the right side is materially used, no source tail is missing, and every source image appears in `timeline.txt` / `timeline-vertical.txt` before comment images.

- [ ] **Step 4: Run complete verification**

Run:

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

Strictly decode changed text files as UTF-8, reject BOM/replacement characters, and report exact test counts and generated page counts.
