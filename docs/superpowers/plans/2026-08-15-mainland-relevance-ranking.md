# Mainland Relevance Ranking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rank PTT candidates by a 0–99 composite of existing heat and configurable Mainland-China relevance.

**Architecture:** Add a pure relevance-ranking module and a UTF-8 keyword config. The PTT adapter writes explainable component scores into metrics, while database insertion refreshes duplicate candidates and initialization recalculates stored PTT candidates.

**Tech Stack:** TypeScript, Node test runner, SQLite, Next.js.

## Global Constraints

- Mainland relevance changes ranking only; it never filters a candidate.
- Preserve the 0–99 score range.
- Default relevance weight is `0.45` and is configurable from `0` to `1`.
- Keep moderation, masking, review, rendering, and publishing behavior unchanged.

---

### Task 1: Relevance algorithm and config

**Files:**
- Create: `config/mainland-relevance-keywords.txt`
- Create: `lib/mainland-relevance.ts`
- Create: `tests/mainland-relevance.test.ts`
- Modify: `.env.example`

**Interfaces:**
- Produces: `parseMainlandKeywords(source: string): string[]`
- Produces: `calculateMainlandRelevance(input, keywords): number`
- Produces: `combineHotAndMainlandScore(hotScore, relevance, weight?): number`
- Produces: `calculateMainlandWeightedScore(input): { hotScore, mainlandRelevance, score }`

- [ ] Write failing tests with literal expected scores for parsing, title/body weighting, and score combination.
- [ ] Run `npm.cmd test -- --test-name-pattern="大陆相关"` and confirm failure.
- [ ] Implement the minimal pure functions and config loader.
- [ ] Re-run the focused tests and confirm success.

### Task 2: PTT adapter and stored-candidate refresh

**Files:**
- Modify: `lib/adapters/ptt.ts`
- Modify: `lib/types.ts`
- Modify: `lib/database.ts`
- Modify: `tests/source-policy-database.test.ts`

**Interfaces:**
- Extends: `EngagementMetrics` with `hotScore` and `mainlandRelevance`.
- Updates: existing `(platform, externalId)` rows with new score and metrics while returning `false` for the inserted count.

- [ ] Write a failing database test proving a duplicate scan refreshes score and metrics.
- [ ] Run the focused database test and confirm failure.
- [ ] Use composite scoring in the PTT adapter and refresh duplicate/stored candidates.
- [ ] Re-run the focused tests and confirm success.

### Task 3: Dashboard, documentation, and verification

**Files:**
- Modify: `components/studio-dashboard.tsx`
- Modify: `README.md`

**Interfaces:**
- Displays: original engagement, non-zero Mainland relevance, and `综合` score label.

- [ ] Update the candidate display and configuration documentation.
- [ ] Recalculate the local database and inspect representative score components.
- [ ] Run `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
