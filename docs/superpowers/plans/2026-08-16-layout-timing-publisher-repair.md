# PTT Layout, Timing, and Publisher Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill the portrait source frame without cropping, derive each page duration from readable content, use the shorter WeChat title frame, and make browser uploading report real portal states instead of hanging or racing redirects.

**Architecture:** `lib/video-timeline.ts` owns deterministic reading-time calculations, while `lib/renderer.ts` consumes one source duration and an array of comment-page durations when writing both orientation timelines. `lib/content-packaging.ts` selects a platform-specific wrapper. Browser publishing gains a portal-entry state check, trigger-aware video upload, and a Bilibili response interpreter while retaining the existing adapters and safety states.

**Tech Stack:** TypeScript, Node.js, Playwright, FFmpeg concat timelines, Node test runner, Next.js.

## Global Constraints

- Bilibili and Douyin titles remain `《湾湾阴间论坛热议：《原标题》》`.
- WeChat Channels titles use `《论坛热议：《原标题》》`.
- No source or comment text may be cropped.
- Reading time uses 10 non-whitespace characters per second, a 1.5-second base, and 0.35 seconds for each additional item.
- Source pages are limited to 5–30 seconds by default; comment pages are limited to 4–20 seconds by default.
- Browser automation must not bypass login, rate limits, verification, or final-submit confirmation.
- All live publication verification uses `autoSubmit=false`.

---

### Task 1: Platform-specific PTT title wrapper

**Files:**
- Modify: `tests/content-packaging.test.ts`
- Modify: `tests/publish-payload.test.ts`
- Modify: `tests/upload-bundle.test.ts`
- Modify: `lib/content-packaging.ts`

**Interfaces:**
- Consumes: cleaned and masked source headline.
- Produces: `buildPlatformTitle(candidate, platform, blockedWords): string` with the platform wrapper preserved inside the platform limit.

- [ ] **Step 1: Write failing tests** expecting Bilibili and Douyin to keep `《湾湾阴间论坛热议：《…》》`, while WeChat emits `《论坛热议：《短題》》` and truncates a long inner title to a literal 16-character closed result.
- [ ] **Step 2: Run** `npm.cmd test -- --test-name-pattern="标题|上传包"` and confirm WeChat still uses the long wrapper.
- [ ] **Step 3: Implement** wrapper selection before calculating the inner-title character budget.
- [ ] **Step 4: Run** the focused tests and confirm the literal titles pass.

### Task 2: Content-based page timing

**Files:**
- Modify: `tests/scoring.test.ts`
- Modify: `lib/video-timeline.ts`
- Modify: `lib/renderer.ts`
- Modify: `.env.example`
- Modify: `README.md`

**Interfaces:**
- Produces: `calculateReadingPageDuration(texts, options): number`.
- Produces: `calculateVideoDuration(sourcePageSeconds, commentPageSeconds): number` where comment durations are an array.
- Consumes in renderer: candidate title/body and each paginated reply group.

- [ ] **Step 1: Write failing tests** with literal expectations: short content stays at 4 seconds, 100 readable characters across two items becomes 12 seconds, URL length is normalized, dense content caps at 20 seconds, and total duration sums the provided values.
- [ ] **Step 2: Run** the timeline tests and confirm the new functions/signature are missing.
- [ ] **Step 3: Implement** whitespace removal, URL normalization, ceiling to 0.5 seconds, clamps, and duration summation.
- [ ] **Step 4: Update renderer** to calculate the source duration and one duration per comment page, write those values into both concat timelines, and return the total duration.
- [ ] **Step 5: Document** `READING_CHARACTERS_PER_SECOND=10`, `SOURCE_PAGE_MAX_SECONDS=30`, and `COMMENT_PAGE_MAX_SECONDS=20`.
- [ ] **Step 6: Run** the focused timing and renderer tests.

### Task 3: Portrait source-frame fill

**Files:**
- Modify: `tests/renderer-layout.test.ts`
- Modify: `lib/renderer.ts`

**Interfaces:**
- Produces: `fitPttSourceFrame(page, maximumBodyFontSize): Promise<SourceFrameFit>`.
- `SourceFrameFit` reports `scrollHeight`, `clientHeight`, `contentBottom`, and `bodyFontSize`.

- [ ] **Step 1: Add a failing Playwright layout test** that builds a 1080×1920 PTT-like frame with medium-length text, calls `fitPttSourceFrame`, and asserts no overflow plus `contentBottom / clientHeight >= 0.70`.
- [ ] **Step 2: Run** the renderer layout test and confirm the fitting function is missing.
- [ ] **Step 3: Extract** source-frame font application from `captureSource`, grow one pixel at a time until the next size overflows, then restore the last fitting size.
- [ ] **Step 4: Call** the extracted function after the PTT source DOM is rebuilt and preserve the existing refusal to screenshot any remaining overflow.
- [ ] **Step 5: Run** all renderer layout tests.

### Task 4: Portal readiness and trigger-aware upload

**Files:**
- Modify: `tests/browser-publish-cover.test.ts`
- Modify: `tests/platform-config.test.ts`
- Modify: `lib/browser-publish/platform-config.ts`
- Modify: `lib/browser-publish/dom.ts`
- Modify: `lib/browser-publish/adapters/shared.ts`

**Interfaces:**
- Adds `uploadTriggers: string[]` to `PlatformPublishConfig`.
- Produces: `waitForPortalUploadEntry(page, platform, timeoutMs): Promise<void>`.
- Produces: `uploadConfiguredVideo(page, platform, videoPath): Promise<void>`.

- [ ] **Step 1: Write failing tests** proving a delayed `/login.html` redirect raises `LoginRequiredError`, trigger-based file chooser is preferred, and hidden input remains a fallback.
- [ ] **Step 2: Run** the browser-publish tests and confirm the missing entry/trigger behavior.
- [ ] **Step 3: Implement** polling across URL, login signals, upload inputs, and upload triggers before upload begins.
- [ ] **Step 4: Implement** file chooser upload with input fallback and update each platform’s real trigger selectors.
- [ ] **Step 5: Run** the browser-publish tests.

### Task 5: Bilibili upload response handling

**Files:**
- Modify: `tests/browser-publish-cover.test.ts`
- Modify: `lib/browser-publish/adapters/shared.ts`

**Interfaces:**
- Produces: `bilibiliUploadFailure(response): Promise<string | undefined>`.
- Upload/editor waiting rejects with `ActionRequiredError` when `/preupload` returns a platform message.

- [ ] **Step 1: Write a failing test** mapping HTTP 406 and `{ code: 601, message: "您上传视频过快，请您稍作休息后再继续" }` to that literal action-required message.
- [ ] **Step 2: Run** the browser-publish tests and confirm the response interpreter is missing.
- [ ] **Step 3: Attach** the response listener before setting the video file and race platform failure against editor visibility.
- [ ] **Step 4: Remove** the listener after either outcome so subsequent navigation cannot leak handlers.
- [ ] **Step 5: Run** the browser-publish tests.

### Task 6: Live non-submit verification

**Files:**
- Generated: `public/generated/<candidate-id>/poster*.png`, `timeline*.txt`, and `video*.mp4`.
- Generated: `data/formal-flow-test/*` diagnostics when a platform remains blocked.

**Interfaces:**
- Consumes the existing real candidate and dedicated browser profiles.
- Produces evidence without clicking a final publish button.

- [ ] **Step 1: Regenerate** the real candidate and inspect both first frames for fill and overflow.
- [ ] **Step 2: Read** both timeline files and verify variable page durations and equal orientation timing.
- [ ] **Step 3: Recreate** the upload bundle and verify platform titles plus cover/poster hash equality.
- [ ] **Step 4: Run** Bilibili and Douyin with `autoSubmit=false`; report platform rate limits or loading failures exactly.
- [ ] **Step 5: Stop** WeChat verification at login and request a user scan if its dedicated profile still redirects to `login.html`.
- [ ] **Step 6: Run** `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`, then inspect UTF-8 encoding and final task state.
