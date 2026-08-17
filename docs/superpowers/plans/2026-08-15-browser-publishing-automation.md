# Browser Publishing Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local worker that automatically publishes queued videos through the official Bilibili, Douyin, and WeChat Channels creator web interfaces.

**Architecture:** A database-backed publication state machine feeds one sequential browser worker. Platform adapters share a persistent-context runtime and DOM helpers while retaining platform-specific field and submit logic.

**Tech Stack:** TypeScript 5.9, Node.js 22, node:sqlite, Playwright Core 1.62, Chrome/Edge, Next.js 16.3.

## Global Constraints

- Never close or attach to the user's ordinary Chrome; use dedicated persistent profiles under `data/browser-profiles/`.
- Automatic final submit is enabled for real queued content; demo content is blocked unless `PUBLISH_ALLOW_DEMO=1`.
- Never bypass QR login, CAPTCHA, slider verification, face verification, or risk-control prompts.
- Bilibili submissions select 自制 because the pipeline performs whole-work secondary creation; source links remain in descriptions.
- Do not claim external publication success without a creator-site success signal or a submitted/published record.
- Preserve UTF-8 without BOM and the existing uncommitted workspace; do not create commits before a repository baseline exists.

---

### Task 1: Publication domain and payload

**Files:**
- Create: `lib/browser-publish/types.ts`
- Create: `lib/browser-publish/payload.ts`
- Create: `lib/publication-state.ts`
- Modify: `lib/types.ts`
- Test: `tests/publication-state.test.ts`
- Test: `tests/publish-payload.test.ts`

**Interfaces:**
- Produces: `PublicationStatus`, `PublishPayload`, `buildPublishPayload(candidate, bundleDir)`, `candidateDistributionStatus(statuses)`.

- [ ] Write tests proving active tasks aggregate to `publishing`, all submitted tasks aggregate to `published`, and Bilibili payloads are marked self-made with the source URL in their description.
- [ ] Run the two new test files and confirm failure because the modules do not exist.
- [ ] Implement the minimal types, aggregation logic, and platform payload builder.
- [ ] Re-run the tests and confirm they pass.

### Task 2: Durable queue and idempotent claiming

**Files:**
- Modify: `lib/database.ts`
- Modify: `lib/types.ts`
- Test: `tests/publication-state.test.ts`

**Interfaces:**
- Produces: `queuePublications(candidateId)`, `claimNextPublication(platform?)`, `updatePublication(id, changes)`, `recoverStalePublications()`, `refreshCandidateDistributionStatus(candidateId)`.

- [ ] Add a failing state test for safe pre-submit retry versus unknown post-submit outcome.
- [ ] Run the test and confirm the expected failure.
- [ ] Add backward-compatible SQLite column migrations and the new queue functions.
- [ ] Change queueing to set candidate status `publishing`, not `published`.
- [ ] Re-run the focused tests.

### Task 3: Persistent browser runtime

**Files:**
- Create: `lib/browser-publish/browser-session.ts`
- Create: `lib/browser-publish/dom.ts`
- Create: `lib/browser-publish/errors.ts`
- Test: `tests/browser-publish.test.ts`

**Interfaces:**
- Produces: `openPublisherSession(platform)`, `findVisible(page, selectors)`, `fillVisible(page, selectors, value)`, `PublisherActionRequiredError`.

- [ ] Write a failing test for login/challenge classification and retry safety.
- [ ] Confirm the failure.
- [ ] Implement dedicated profile paths, visible Chrome launch, common DOM helpers, screenshots, and typed failures.
- [ ] Re-run the focused test.

### Task 4: Three creator-site adapters

**Files:**
- Create: `lib/browser-publish/adapters/bilibili.ts`
- Create: `lib/browser-publish/adapters/douyin.ts`
- Create: `lib/browser-publish/adapters/wechat-channels.ts`
- Create: `lib/browser-publish/adapters/index.ts`
- Test: `tests/browser-publish.test.ts`

**Interfaces:**
- Produces: `publisherFor(platform)` returning an adapter with `loginUrl`, `uploadUrl`, `prepare(page, payload)`, `submit(page)`, and `readResult(page)`.

- [ ] Add failing adapter contract tests for official URLs, Bilibili self-made selection, automatic submit configuration, and per-platform field limits.
- [ ] Confirm the failures.
- [ ] Implement robust selector lists and platform-specific upload/compose/submit logic.
- [ ] Re-run focused tests.

### Task 5: Worker and account login tool

**Files:**
- Create: `lib/browser-publish/worker.ts`
- Create: `scripts/publisher.ts`
- Create: `scripts/publisher-login.ts`
- Modify: `scripts/scheduler.ts`
- Modify: `package.json`
- Modify: `.env.example`

**Interfaces:**
- Produces: `processNextPublication(options)`, `npm run publisher`, `npm run publisher:login -- <platform>`.

- [ ] Add a failing worker decision test showing demo tasks are blocked and unknown post-submit failures are not retried.
- [ ] Confirm the failure.
- [ ] Implement sequential polling, dry-run, login setup, scheduler integration, recovery, and structured logs.
- [ ] Re-run focused and full tests.

### Task 6: Upload bundle and dashboard status

**Files:**
- Modify: `lib/publishers.ts`
- Modify: `components/studio-dashboard.tsx`
- Modify: `README.md`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: expanded `Publication` records and browser worker commands.
- Produces: platform-ready metadata files and visible publication status/error summaries.

- [ ] Update upload bundles with platform metadata and preserve source audit data.
- [ ] Update dashboard copy from API/manual placeholders to browser automation states.
- [ ] Document first-login, worker, dry-run, automatic submit, and recovery commands.
- [ ] Explicitly ignore browser profiles and publication artifacts.

### Task 7: Verification

**Files:**
- Verify only.

- [ ] Run `npm.cmd test` and require zero failures.
- [ ] Run `npm.cmd run lint` and require exit code 0.
- [ ] Run `npm.cmd run build` and require exit code 0.
- [ ] Run `npm.cmd run publisher -- --once --dry-run` with no eligible task and require a clean no-work exit.
- [ ] Run UTF-8/BOM checks on all modified text files and `git diff --check`.
