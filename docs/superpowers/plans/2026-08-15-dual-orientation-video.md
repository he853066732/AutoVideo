# PTT Dual-Orientation Video Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate a complete landscape master for Bilibili and one shared portrait master for Douyin and WeChat Channels without cropping content.

**Architecture:** Parameterize the current HTML/Playwright/FFmpeg renderer by a `VideoLayout` descriptor, render both descriptors from the same candidate, persist both paths, then select the correct packaged file in the platform payload builder.

**Tech Stack:** TypeScript, Playwright Core, FFmpeg, Node SQLite, Node test runner.

## Global Constraints

- Landscape output is exactly 1920×1080.
- Portrait output is exactly 1080×1920.
- Portrait is re-rendered from structured content; no crop filter is allowed.
- Douyin and WeChat Channels use the same portrait file.
- Bilibili continues to use the landscape file.
- Existing PTT masking, usernames, up-to-100 comments, timing, and fixed BGM remain unchanged.

---

### Task 1: Platform media mapping

**Files:**
- Modify: `tests/publish-payload.test.ts`
- Modify: `lib/browser-publish/payload.ts`

**Interfaces:**
- Produces: `buildPublishPayload(candidate, bundleDir, platform)` choosing `video.mp4` for Bilibili and `video-vertical.mp4` for the other two platforms.

- [ ] Add failing literal path assertions for all three platforms.
- [ ] Run the focused test and confirm the old single-file mapping fails.
- [ ] Implement the platform mapping.
- [ ] Run the focused test and confirm it passes.

### Task 2: Layout-aware HTML renderer

**Files:**
- Modify: `tests/renderer-masking.test.ts`
- Modify: `lib/renderer.ts`

**Interfaces:**
- Produces: `VideoLayout`, `VIDEO_LAYOUTS`, and layout-aware `buildCommentPageHtml` / poster rendering.

- [ ] Add failing assertions for literal 1920×1080 and 1080×1920 HTML canvases.
- [ ] Run the focused renderer tests and confirm portrait support is absent.
- [ ] Parameterize dimensions, font sizes, and overflow fitting without a crop conversion.
- [ ] Run focused renderer tests.

### Task 3: Persist and package both masters

**Files:**
- Modify: `lib/types.ts`
- Modify: `lib/database.ts`
- Modify: `lib/renderer.ts`
- Modify: `lib/publishers.ts`
- Modify: `components/studio-dashboard.tsx`
- Test: `tests/upload-bundle.test.ts`

**Interfaces:**
- Produces: `Candidate.verticalVideoPath`, `Candidate.verticalScreenshotPath`, and upload bundles containing both orientations.

- [ ] Add a failing upload-bundle test using real temporary media files and SQLite state.
- [ ] Add backward-compatible SQLite columns and candidate mapping.
- [ ] Render two timelines and two H.264/AAC MP4 outputs.
- [ ] Copy both videos and both covers into the upload bundle.
- [ ] Show a regenerate action for old rendered candidates without a portrait master.
- [ ] Run focused tests.

### Task 4: Integration verification and documentation

**Files:**
- Modify: `README.md`
- Modify: `.env.example` only if a portrait-specific setting is required.

**Interfaces:**
- Consumes both renderer outputs and platform payload mapping.

- [ ] Render one real PTT candidate into both masters.
- [ ] Use FFprobe to assert 1920×1080 and 1080×1920.
- [ ] Inspect both poster images for complete content and masking.
- [ ] Run `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
- [ ] Update README with filenames and platform mapping.
