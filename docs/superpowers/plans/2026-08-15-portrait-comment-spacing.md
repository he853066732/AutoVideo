# Portrait Comment Spacing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make portrait PTT comments stack compactly from the top instead of stretching across the full page.

**Architecture:** Keep the existing HTML renderer and pagination. Change only the comment-page layout contract so cards use natural height, then verify the rendered artifact and the complete application.

**Tech Stack:** TypeScript, Node test runner, Playwright, FFmpeg, Next.js.

## Global Constraints

- Preserve every comment and username.
- Do not crop overflow.
- Do not change page timing, BGM, masking, or platform media mapping.

---

### Task 1: Compact portrait comment cards

**Files:**
- Modify: `tests/renderer-layout.test.ts`
- Modify: `lib/renderer.ts`

**Interfaces:**
- Consumes: `buildCommentPageHtml(candidate, comments, screening, layout)`
- Produces: comment HTML whose cards stack at natural height from the top.

- [ ] **Step 1: Write the failing test**

Add a test that renders three portrait comments and asserts the comment container uses top alignment while cards use `flex: 0 0 auto`.

- [ ] **Step 2: Run the focused test**

Run `npm.cmd test -- --test-name-pattern="竖屏少量评论紧凑排列"` and confirm it fails because the current HTML contains `flex:1`.

- [ ] **Step 3: Implement the minimal layout change**

Update comment-page CSS to make `.comments` top-aligned and `.ptt-comment,.x-comment` natural-height cards with compact padding.

- [ ] **Step 4: Verify the fix**

Run the focused test, regenerate the real PTT sample, inspect `comments-vertical/comment-001.png`, then run `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
