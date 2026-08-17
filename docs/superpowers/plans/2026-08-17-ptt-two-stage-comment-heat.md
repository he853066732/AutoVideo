# PTT Two-Stage Comment Heat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Filter PTT posts cheaply before article fetch, rank survivors with five real-comment signals, skip every previously seen post before expensive work, and run one local automation cycle every 20 minutes.

**Architecture:** The pipeline loads completed PTT external IDs from SQLite and passes them into the adapter. The adapter filters board entries by ID and forum heat before fetching article pages, calculates a pure comment-heat result from all parsed comments, and stores at most 100 comments for rendering. Incomplete candidates are refreshed on later scans. Email selection orders by that final heat score, using mainland relevance only as a tie-breaker.

**Tech Stack:** TypeScript, Cheerio, Node.js test runner, Node SQLite, Next.js 16, Codex local cron automation.

## Global Constraints

- `PTT_MIN_FORUM_HEAT` defaults to 10.
- `PTT_MIN_COMMENTS` remains 10.
- `PTT_MIN_HOT_SCORE` remains 65 and now means the five-factor comment heat.
- Comment weights are 30% total count, 25% unique commenters, 25% growth velocity, 10% average length, and 10% low repetition.
- Final automated selection is comment heat first, mainland relevance only for an exact heat tie.
- Existing media, email deliveries, publication records, and source rows are never deleted.
- Only one scheduling mechanism may be active.

---

### Task 1: Five-factor PTT comment heat

**Files:**
- Modify: `lib/scoring.ts`
- Modify: `lib/types.ts`
- Test: `tests/scoring.test.ts`

**Interfaces:**
- Produces: `calculatePttCommentHeat({ comments, ageMinutes }): PttCommentHeat`
- `PttCommentHeat` contains `score`, `totalComments`, `uniqueCommenters`, `commentsPerHour`, `averageCommentLength`, and `repetitionRate`.

- [ ] Add a failing test with hand-derived fixtures proving zero comments score zero and every returned statistic is correct.
- [ ] Add a failing comparison proving unique, longer, non-repeated comments outrank repeated short comments with the same count and age.
- [ ] Run `node --import tsx --test tests/scoring.test.ts` and confirm failures are caused by the missing API.
- [ ] Implement exact normalization, logarithmic component scores, weights, and 0～99 clamping.
- [ ] Re-run the focused test and confirm it passes.

### Task 2: Board-level prefilter

**Files:**
- Modify: `lib/hot-threshold.ts`
- Modify: `lib/adapters/ptt.ts`
- Test: `tests/ptt-adapter.test.ts`
- Test: `tests/hot-threshold.test.ts`

**Interfaces:**
- Produces: `getPttMinimumForumHeat(): number`.
- Produces: `selectPttBoardEntry(html, { minimumForumHeat, excludedExternalIds })` returning zero or one board entry.
- `fetchPttCandidates(options)` accepts `excludedExternalIds` and `minimumForumHeat`.

- [ ] Add failing configuration tests for default 10, disabling with 0, rounding, and clamping.
- [ ] Add failing HTML tests where the highest forum-heat post is excluded by ID, a score-9 post is below the floor, and a score-12 post is selected.
- [ ] Run the two focused test files and confirm the new behavior is missing.
- [ ] Implement configuration parsing, stable external-ID extraction, duplicate filtering, forum thresholding, and one-per-board selection before `fetchArticle`.
- [ ] Re-run focused tests and confirm they pass.

### Task 3: Comment-based candidate construction and database prefilter

**Files:**
- Modify: `lib/adapters/ptt.ts`
- Modify: `lib/database.ts`
- Modify: `lib/pipeline.ts`
- Test: `tests/source-policy-database.test.ts`

**Interfaces:**
- Produces: `listProcessedPttExternalIds(): Set<string>`.
- PTT candidates store the five comment metrics and use comment heat as `score` and `metrics.hotScore`.

- [x] Add a failing database test proving only completed PTT IDs are returned while pending PTT and X IDs are excluded.
- [ ] Run the focused database test and confirm the new query API is absent.
- [ ] Parse all comments for statistics while returning the first 100 for video.
- [ ] Calculate mainland relevance separately and store it without adding it to `score`.
- [x] Pass completed IDs and forum threshold from `runScan()` to `fetchPttCandidates()`.
- [ ] Recalculate historical scores from stored comments and discovery age using the new formula.
- [ ] Re-run database and scoring tests.

### Task 4: Highest-heat selection and dashboard copy

**Files:**
- Modify: `lib/database.ts`
- Modify: `lib/types.ts`
- Modify: `components/studio-dashboard.tsx`
- Modify: `lib/email-delivery/mailer.ts`
- Modify: `.env.local`
- Modify: `.env.example`
- Modify: `README.md`
- Test: `tests/email-automation.test.ts`

**Interfaces:**
- Dashboard snapshots expose `minimumForumHeat`.
- Candidate selection orders by `score DESC`, then `metrics.mainlandRelevance DESC`, then `published_at DESC`.

- [ ] Change the selection regression fixture so a lower mainland relevance cannot beat a higher comment heat, and equal heat uses relevance as tie-breaker.
- [ ] Run the email automation test and confirm the tie behavior is not implemented.
- [ ] Implement SQL ordering and update UI/email language from combined score to comment heat signals.
- [ ] Add and document `PTT_MIN_FORUM_HEAT=10`.
- [ ] Re-run focused tests.

### Task 5: Verification and automatic timer

**Files:**
- Verify all modified files.
- Create one Codex local cron automation for project `7067af04-7aef-4267-b036-4b3552a21b0c`.

- [ ] Run `npm test` and require zero failures.
- [ ] Run `npm run lint` and require exit code 0.
- [ ] Run `npm run build` and require exit code 0.
- [ ] Run a live PTT scan diagnostic without sending email and inspect prefilter counts and final metrics.
- [ ] Validate explicit UTF-8 without BOM corruption, suspicious replacement characters, and malformed JSON or TypeScript.
- [ ] Confirm no `scripts/scheduler.ts` process and no matching Codex automation already exists.
- [ ] Create an active local cron automation that runs `npm run email:cycle` every 20 minutes with failed-run-only notifications.
- [ ] View the created automation and report its active status and next execution information without exposing its raw recurrence rule.
