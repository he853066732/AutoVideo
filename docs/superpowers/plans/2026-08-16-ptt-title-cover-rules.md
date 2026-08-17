# PTT Title and Cover Rules Implementation Plan

> Superseded by `2026-08-16-ptt-title-wrapper-first-frame-cover.md`; retained as historical implementation context.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:test-driven-development and superpowers:verification-before-completion. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate deterministic, platform-safe PTT titles and dedicated landscape/portrait covers, then upload those covers through the existing browser publisher.

**Architecture:** A new `content-packaging` module owns all title normalization and platform limits. The renderer consumes the same normalized headline to generate standalone cover images, while the bundle exporter and browser payload reuse the title functions so no layer invents its own rules. Platform DOM configuration supplies cover selectors to one shared upload routine.

**Tech Stack:** TypeScript, Node.js, Playwright, HTML/CSS screenshot rendering, Node test runner.

## Global Constraints

- Do not change the existing video poster or comment-page layout.
- Do not invent facts or add clickbait wording.
- Preserve Traditional Chinese except the explicitly requested `中国/中國 → 大陆` title replacement.
- Text titles use `台湾/台灣/臺灣 → 島內`; visual covers keep the existing replacement-image rule.
- Generate 1920×1080 and 1080×1920 covers without cropping one orientation into the other.
- Keep backward compatibility for previously rendered candidates that only contain `poster*.png`.

---

### Task 1: Central title rules

**Files:**
- Create: `lib/content-packaging.ts`
- Create: `tests/content-packaging.test.ts`

**Interfaces:**
- Produces: `cleanSourceTitle(value: string): string`
- Produces: `maskPublishTitle(value: string, blockedWords: string[]): string`
- Produces: `buildPlatformTitle(candidate, platform, blockedWords): string`
- Produces: `buildCoverHeadline(candidate, blockedWords): string`

- [ ] **Step 1: Write failing tests** for repeated PTT prefixes, bracket categories, URLs, sensitive replacements, platform limits, empty fallback, and the 6-character video-channel minimum.
- [ ] **Step 2: Run** `npm.cmd test -- --test-name-pattern="标题规则"` and confirm missing-module failures.
- [ ] **Step 3: Implement** deterministic character-safe cleanup, replacement, fallback, padding, and ellipsis truncation.
- [ ] **Step 4: Run** the title-rule tests and confirm all pass.

### Task 2: Dedicated cover rendering

**Files:**
- Modify: `lib/renderer.ts`
- Modify: `tests/renderer-layout.test.ts`

**Interfaces:**
- Consumes: `buildCoverHeadline(candidate, blockedWords)`
- Produces: `buildCoverHtml(candidate, screening, layout): string`
- Produces files: `public/generated/<id>/cover.png` and `cover-vertical.png`

- [ ] **Step 1: Write failing layout tests** asserting exact canvas dimensions, only `.cover-label` and `.cover-title` content blocks, absent username/body text, and visual sensitive masking.
- [ ] **Step 2: Run** the layout tests and confirm `buildCoverHtml` is missing.
- [ ] **Step 3: Implement** a minimal black/yellow cover with orientation-specific safe-area padding and title-length font sizing.
- [ ] **Step 4: Add cover paths to both render variants**, screenshot each after the existing poster, and keep the cover outside the video timeline.
- [ ] **Step 5: Run** renderer tests and inspect generated HTML bounds.

### Task 3: Upload bundle and platform titles

**Files:**
- Modify: `lib/publishers.ts`
- Modify: `lib/browser-publish/payload.ts`
- Modify: `tests/upload-bundle.test.ts`
- Modify: `tests/publish-payload.test.ts`

**Interfaces:**
- Consumes: `buildPlatformTitle` and generated cover files.
- Produces bundle files: `cover.png`, `cover-vertical.png`, `title.txt`, `title-bilibili.txt`, `title-douyin.txt`, `title-wechat-channels.txt`.

- [ ] **Step 1: Write failing tests** proving dedicated cover files beat posters, old posters remain valid fallbacks, and all title files use the central rules.
- [ ] **Step 2: Run** bundle/payload tests and confirm failures.
- [ ] **Step 3: Update** bundle copying with `existsSync` fallback and write UTF-8 platform title files.
- [ ] **Step 4: Replace** payload-local truncation with the central title builder.
- [ ] **Step 5: Run** bundle and payload tests.

### Task 4: Browser cover upload

**Files:**
- Modify: `lib/browser-publish/platform-config.ts`
- Modify: `lib/browser-publish/adapters/shared.ts`
- Modify: `tests/platform-config.test.ts`
- Modify: `tests/dom.test.ts`

**Interfaces:**
- Adds to `PlatformPublishConfig`: `coverInputs`, `coverTriggers`, `coverConfirmButtons`.
- Produces: `uploadConfiguredCover(page, platform, coverPath): Promise<void>`.

- [ ] **Step 1: Write failing tests** requiring nonempty image-input and trigger selectors for all platforms and verifying direct-input plus trigger-then-input behavior with fake locators.
- [ ] **Step 2: Run** platform/DOM tests and confirm failures.
- [ ] **Step 3: Implement** cover upload after the editor becomes available and before title filling; click an optional confirmation button when the platform opens a cover dialog.
- [ ] **Step 4: Fail clearly** when neither direct input nor trigger flow finds a cover field so the worker records an artifact instead of submitting a random frame.
- [ ] **Step 5: Run** platform/DOM tests.

### Task 5: Documentation and verification

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Document** title cleanup, platform limits, independent cover files, poster fallback, and automatic cover upload.
- [ ] **Step 2: Run** `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
- [ ] **Step 3: Generate** one landscape and one portrait sample cover from a real local candidate and visually inspect both for overflow and unintended decoration.
- [ ] **Step 4: Re-read modified UTF-8 files and scan for BOM, replacement characters, mojibake, placeholders, and temporary artifacts.**
