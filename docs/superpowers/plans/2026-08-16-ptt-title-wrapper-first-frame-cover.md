# PTT Fixed Title Wrapper and First-Frame Cover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:test-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Format every PTT publication title as `《湾湾阴间论坛热议：《原标题》》` and use each video orientation's first frame as its uploaded cover.

**Architecture:** Keep title cleanup and masking centralized in `lib/content-packaging.ts`, then wrap and truncate only the inner original title so the fixed frame survives all platform limits. Remove standalone cover rendering, and make `lib/publishers.ts` copy `poster*.png` into the upload bundle's existing cover filenames so the browser publisher needs no platform-specific workflow change.

**Tech Stack:** TypeScript, Node.js, Playwright, Node test runner, Next.js.

## Global Constraints

- The exact title frame is `《湾湾阴间论坛热议：《原标题》》`.
- Keep existing PTT prefix cleanup and sensitive-word replacement before wrapping the original title.
- Preserve the 70-character Bilibili, 55-character Douyin, and 16-character WeChat Channels limits.
- Truncate only the inner title and preserve both closing `》》` characters.
- Landscape cover content must equal `poster.png`; portrait cover content must equal `poster-vertical.png`.
- Ignore stale standalone covers in prior render directories.
- Do not change the video first-screen or comment-page layout.

---

### Task 1: Fixed publication title frame

**Files:**
- Modify: `tests/content-packaging.test.ts`
- Modify: `tests/publish-payload.test.ts`
- Modify: `lib/content-packaging.ts`

**Interfaces:**
- Consumes: `cleanSourceTitle(value: string): string` and `maskPublishTitle(value: string, blockedWords: string[]): string`.
- Produces: `buildPlatformTitle(candidate, platform, blockedWords): string` with an intact fixed wrapper.

- [ ] **Step 1: Write failing tests** that expect `Re: [新聞] 中國與台灣消息` to become `《湾湾阴间论坛热议：《大陆與島內消息》》`, expect empty input to wrap the board fallback, and expect all length-limited titles to end in `…》》`.
- [ ] **Step 2: Run** `npm.cmd test -- tests/content-packaging.test.ts tests/publish-payload.test.ts` and verify the old unwrapped implementation fails those assertions.
- [ ] **Step 3: Implement** a fixed prefix/suffix formatter that calculates the remaining inner-title character budget from each platform limit and truncates only that inner title.
- [ ] **Step 4: Run** the focused title tests and verify they pass.

### Task 2: First-frame upload covers

**Files:**
- Modify: `tests/upload-bundle.test.ts`
- Delete: `tests/cover-rules.test.ts`
- Modify: `lib/publishers.ts`
- Modify: `lib/renderer.ts`

**Interfaces:**
- Consumes: candidate `screenshotPath` and `verticalScreenshotPath`.
- Produces: upload-bundle `cover.png` copied from the landscape poster and `cover-vertical.png` copied from the portrait poster.

- [ ] **Step 1: Change the bundle test fixture** to retain stale `cover*.png` files while asserting that the exported covers equal `poster*.png` instead.
- [ ] **Step 2: Run** `npm.cmd test -- tests/upload-bundle.test.ts` and verify the current dedicated-cover preference fails.
- [ ] **Step 3: Remove** dedicated-cover path detection from the bundle exporter and always copy the corresponding poster.
- [ ] **Step 4: Remove** `buildCoverHtml`, the render variant cover paths, and the standalone cover screenshot step from the renderer.
- [ ] **Step 5: Delete** tests that only specify the removed standalone-cover HTML feature, then rerun the focused bundle and renderer tests.

### Task 3: Documentation, stale artifacts, and verification

**Files:**
- Modify: `README.md`
- Delete: `public/generated/cover-rule-preview/landscape.png`
- Delete: `public/generated/cover-rule-preview/portrait.png`

**Interfaces:**
- Documents the final title/cover contract used by operators and browser publishing.

- [ ] **Step 1: Update** README scope and rules to show the exact title frame and explain that covers are the corresponding video first frames.
- [ ] **Step 2: Resolve and verify** that `public/generated/cover-rule-preview` is inside the workspace, then remove only that generated preview directory.
- [ ] **Step 3: Run** `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
- [ ] **Step 4: Re-read** modified text as UTF-8, inspect the diff, and scan for BOM, replacement characters, mojibake, and stale independent-cover references in active documentation.
