# PTT All Hotboards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the fixed PTT board whitelist with dynamic discovery of every board listed on PTT's official hotboards page.

**Architecture:** Add pure hotboard and board-entry parsers around the existing Cheerio adapter, then make the live scanner consume the discovered board list. Extend the topic model with `general` and adapt scoring, publishing tags, and UI copy without changing moderation or publication safeguards.

**Tech Stack:** TypeScript, Cheerio, Node test runner, Next.js, SQLite.

## Global Constraints

- Scan every board returned by PTT `hotboards.html`.
- Keep one candidate per board per scan.
- Keep 72-hour age filtering, safety moderation, comment filtering, deduplication, and manual approval.
- Keep X disabled.

---

### Task 1: Dynamic PTT hotboard discovery

**Files:**
- Create: `tests/ptt-adapter.test.ts`
- Modify: `lib/adapters/ptt.ts`

**Interfaces:**
- Produces: `parsePttHotBoards(html: string): Array<{ name: string; topic: Topic }>`
- Produces: `isUsefulPttEntry(title: string): boolean`

- [ ] Write failing tests proving arbitrary hotboards are returned, duplicates are removed, and a non-keyword C_Chat title is accepted.
- [ ] Run `npm.cmd test -- --test-name-pattern="PTT 热门看板"` and confirm failure.
- [ ] Implement the pure parsers and make `fetchPttCandidates()` request `hotboards.html` instead of using a fixed list.
- [ ] Re-run the focused tests and confirm success.

### Task 2: General topic support

**Files:**
- Modify: `lib/types.ts`
- Modify: `lib/scoring.ts`
- Modify: `lib/browser-publish/payload.ts`
- Modify: `components/studio-dashboard.tsx`
- Modify: `tests/scoring.test.ts`
- Modify: `tests/publish-payload.test.ts`

**Interfaces:**
- Extends: `Topic` with `general`.
- Produces: general candidates with neutral hot-topic scoring, tags `热门` and `资讯`, and UI label `综合热点`.

- [ ] Write failing tests for general-topic scoring and publish tags.
- [ ] Run the focused tests and confirm failure.
- [ ] Implement the type, score, tag, and UI changes.
- [ ] Re-run the focused tests and confirm success.

### Task 3: Documentation and live verification

**Files:**
- Modify: `README.md`

**Interfaces:**
- Verifies: live PTT hotboard discovery includes boards outside the previous whitelist.

- [ ] Update the README scanning scope and candidate limits.
- [ ] Run a read-only live hotboard discovery check.
- [ ] Run `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
