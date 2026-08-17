# Automatic Email Delivery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace scheduled browser publishing with reliable QQ SMTP delivery of the generated landscape and portrait PTT videos.

**Architecture:** Add an email-delivery queue to SQLite, a focused mailer module with injected transport for tests, and an automation cycle that scans, selects one newly inserted top candidate, renders it, and sends two messages. Keep the old browser publisher available only as legacy/manual code while switching the scheduler and dashboard to email delivery.

**Tech Stack:** Node.js 22, TypeScript, node:sqlite, Nodemailer, Next.js, Node test runner.

## Global Constraints

- Recipient and default sender: `853066732@qq.com`.
- QQ SMTP authorization code must only live in `.env.local`.
- One new PTT candidate per 20-minute scan cycle; no fallback below the current hot-score threshold.
- Send landscape and portrait variants in separate messages.
- Never send demo or X content.
- Retry a failed delivery at most three times; never duplicate a sent delivery.

---

### Task 1: Mail configuration and message construction

**Files:**
- Create: `lib/email-delivery/config.ts`
- Create: `lib/email-delivery/mailer.ts`
- Test: `tests/email-delivery.test.ts`
- Modify: `package.json`

**Interfaces:**
- Produces: `getEmailDeliveryConfig()`, `emailDeliveryReadiness()`, `buildCandidateEmailMessages()`, `sendCandidateEmails()`.

- [ ] Write failing tests for QQ defaults, missing authorization code, two-message attachment layout, and the 18MB boundary.
- [ ] Run `node --import tsx --test tests/email-delivery.test.ts` and confirm the imports/behaviors fail because the feature is absent.
- [ ] Install Nodemailer and implement only the behavior required by the tests.
- [ ] Re-run the focused test and confirm it passes.

### Task 2: Durable delivery queue

**Files:**
- Modify: `lib/types.ts`
- Modify: `lib/database.ts`
- Test: `tests/email-delivery-database.test.ts`

**Interfaces:**
- Produces: `queueEmailDelivery()`, `claimNextEmailDelivery()`, `updateEmailDelivery()`, `listEmailDeliveries()`, `findTopNewPttCandidateSince()`.

- [ ] Write failing database tests proving candidate uniqueness, single claiming, top-new-candidate selection, demo/X exclusion, and three-attempt retry cutoff.
- [ ] Run the focused database test and confirm the expected missing-schema/function failures.
- [ ] Add the SQLite table, mapping and queue functions; keep existing publication tables intact.
- [ ] Re-run the focused database test and confirm it passes.

### Task 3: Rendering and delivery worker

**Files:**
- Create: `lib/email-delivery/worker.ts`
- Test: `tests/email-delivery-worker.test.ts`

**Interfaces:**
- Produces: `runEmailDeliveryOnce(dependencies?)` and `queueTopCandidateFromScan(startedAt, recipient)`.

- [ ] Write failing tests for rendered-file reuse, automatic rendering, success state, failure retry state, and no configured SMTP.
- [ ] Run the focused test and confirm failures are caused by the missing worker.
- [ ] Implement the worker using injected render/send dependencies and the real defaults.
- [ ] Re-run the focused test and confirm it passes.

### Task 4: Scheduler and manual API/UI switch

**Files:**
- Modify: `scripts/scheduler.ts`
- Create: `app/api/posts/[id]/email/route.ts`
- Modify: `components/studio-dashboard.tsx`
- Modify: `app/layout.tsx`
- Modify: `lib/database.ts`
- Test: `tests/email-automation.test.ts`

**Interfaces:**
- Produces: `runEmailAutomationCycle()` and a POST email endpoint for rendered PTT candidates.

- [ ] Write failing tests proving a scan queues only the highest new candidate and that an empty/under-threshold scan sends nothing.
- [ ] Run the focused test and confirm it fails because the cycle is missing.
- [ ] Switch the scheduler to a single 20-minute email cycle and update the dashboard snapshot/UI.
- [ ] Re-run focused tests and confirm they pass.

### Task 5: Local configuration, documentation and verification

**Files:**
- Modify: `.env.example`
- Create: `.env.local`
- Modify: `README.md`
- Modify: `package-lock.json`

- [ ] Add QQ SMTP defaults and a blank authorization-code placeholder without exposing a password.
- [ ] Add dry-run output that reports configuration readiness without sending.
- [ ] Run `npm.cmd test`, `npm.cmd run lint`, and `npm.cmd run build`.
- [ ] Re-read changed text as strict UTF-8, check for BOM/replacement characters, and inspect the final diff/status.
