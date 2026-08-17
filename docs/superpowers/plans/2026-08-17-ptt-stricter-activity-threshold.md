# PTT Stricter Activity Threshold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent low-interaction PTT posts, especially posts with no usable comments, from entering the video and email pipeline.

**Architecture:** Add a PTT-specific comment maturity factor to the existing heat score, then enforce independent heat-score and usable-comment floors at both scan and database-query boundaries. Historical rankings are refreshed from stored comments so old and new candidates follow the same rules.

**Tech Stack:** TypeScript, Node.js test runner, Node SQLite, Next.js 16.

## Global Constraints

- Default PTT minimum hot score is 65.
- Default PTT minimum usable comment count is 10.
- Zero disables only the corresponding threshold.
- Mainland relevance cannot rescue a candidate below either activity threshold.
- Existing database, rendered media, and email history must not be deleted or resent.

---

### Task 1: PTT comment-aware heat score

**Files:**
- Modify: `lib/scoring.ts`
- Modify: `lib/mainland-relevance.ts`
- Modify: `lib/adapters/ptt.ts`
- Test: `tests/scoring.test.ts`

**Interfaces:**
- Produces: `calculatePttHotScore(input: ScoreInput): number`
- Produces: `calculatePttMainlandWeightedScore(input): { hotScore; mainlandRelevance; score }`

- [ ] Add a failing test asserting that 3 pushes and 0 comments produce PTT heat 0, while 10 comments use the complete heat score.
- [ ] Run `node --import tsx --test tests/scoring.test.ts` and confirm the missing PTT score behavior fails.
- [ ] Implement a `min(1, replies / 10)` maturity factor around the existing score and route the PTT adapter through it.
- [ ] Store the fetched PTT comment count in `metrics.replies`.
- [ ] Re-run the focused scoring test and confirm it passes.

### Task 2: Independent heat and comment gates

**Files:**
- Modify: `lib/hot-threshold.ts`
- Modify: `lib/pipeline.ts`
- Test: `tests/hot-threshold.test.ts`

**Interfaces:**
- Produces: `getPttMinimumComments(): number`
- Produces: `passesPttMinimumActivity(candidate, minimumHotScore?, minimumComments?): boolean`

- [ ] Add failing tests for defaults 65 and 10, configuration normalization, and the two independent rejection branches.
- [ ] Run `node --import tsx --test tests/hot-threshold.test.ts` and confirm failure against the old heat-only gate.
- [ ] Implement comment configuration and the combined activity predicate.
- [ ] Move pipeline threshold evaluation after comment safety filtering and use the combined predicate.
- [ ] Re-run the focused threshold test and confirm it passes.

### Task 3: Historical candidate consistency

**Files:**
- Modify: `lib/database.ts`
- Modify: `lib/types.ts`
- Test: `tests/source-policy-database.test.ts`

**Interfaces:**
- Dashboard snapshots expose `minimumComments: number`.
- `listCandidates()` applies both PTT activity thresholds.

- [ ] Add a failing database test showing a high-score zero-comment PTT record remains stored but is hidden.
- [ ] Run `node --import tsx --test tests/source-policy-database.test.ts` and confirm the record is incorrectly visible.
- [ ] Recalculate historical PTT rankings from `replies_json` using the PTT score.
- [ ] Add the comment-count predicate to the history query without deleting records.
- [ ] Re-run the database test and confirm it passes.

### Task 4: Configuration and user-visible copy

**Files:**
- Modify: `.env.local`
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `components/studio-dashboard.tsx`

- [ ] Set the local heat floor to 65 and add a 10-comment floor.
- [ ] Document both settings and their independent disable behavior.
- [ ] Display both active thresholds in the dashboard scan status.

### Task 5: Verification

**Files:**
- Verify all modified files.

- [ ] Run the focused tests for scoring, thresholds, database filtering, and email automation.
- [ ] Run `npm test`.
- [ ] Run `npm run lint`.
- [ ] Run `npm run build`.
- [ ] Re-read modified text as explicit UTF-8 and inspect `git diff --check` plus `git diff --no-index /dev/null <file>` where needed for untracked files.
- [ ] Query the local database and confirm the reported zero-comment post recalculates to 0 and no longer appears in eligible candidates, without sending email.
