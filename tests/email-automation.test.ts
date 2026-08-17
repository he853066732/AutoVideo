import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { runEmailAutomationCycle } from "../lib/email-delivery/automation";
import { getEmailDeliveryConfig } from "../lib/email-delivery/config";
import type { CandidateInput } from "../lib/types";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "xptt-email-automation-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
process.env.PTT_MIN_HOT_SCORE = "0";
process.env.PTT_MIN_COMMENTS = "0";

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

function input(externalId: string, score: number, mainlandRelevance = 0): CandidateInput {
  return {
    platform: "ptt",
    externalId,
    topic: "general",
    board: "Gossiping",
    authorName: "tester",
    sourceUrl: `https://www.ptt.cc/${externalId}`,
    title: externalId,
    originalText: "原文",
    translatedText: "原文",
    sourceLanguage: "zh-TW",
    publishedAt: "2026-08-16T00:00:00.000Z",
    score,
    riskLevel: "low",
    riskReasons: [],
    metrics: { hotScore: score, mainlandRelevance },
    replies: [],
  };
}

test("每轮只把本轮评论热度最高的合格候选加入邮箱队列", async () => {
  let deliveryRuns = 0;
  const result = await runEmailAutomationCycle({
    config: getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" }),
    async scan() {
      database.insertCandidate(input("cycle-low", 60));
      database.insertCandidate(input("cycle-high", 90));
      const eligibleCandidateIds = ["cycle-low", "cycle-high"].map((externalId) => (
        database.getCandidateBySourceKey("ptt", externalId)!.id
      ));
      return { discovered: 2, inserted: 2, eligibleCandidateIds, blocked: 0, errors: [] };
    },
    async deliver() {
      deliveryRuns += 1;
      return { status: "idle" as const };
    },
  });

  assert.equal(result.queuedCandidate?.externalId, "cycle-high");
  assert.equal(deliveryRuns, 1);
  const queued = database.getDatabase()
    .prepare("SELECT COUNT(*) AS count FROM email_deliveries")
    .get() as { count: number };
  assert.equal(Number(queued.count), 1);
});

test("本轮没有新增候选时不会补发旧帖", async () => {
  database.insertCandidate(input("old-candidate", 99));
  let deliveryRuns = 0;

  const result = await runEmailAutomationCycle({
    config: getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" }),
    async scan() {
      return { discovered: 0, inserted: 0, eligibleCandidateIds: [], blocked: 0, errors: [] };
    },
    async deliver() {
      deliveryRuns += 1;
      return { status: "idle" as const };
    },
  });

  assert.equal(result.queuedCandidate, undefined);
  assert.equal(deliveryRuns, 1);
  assert.equal(database.listEmailDeliveriesForCandidate(
    database.getCandidateBySourceKey("ptt", "old-candidate")!.id,
  ).length, 0);
});

test("评论热度同分时才用大陆相关性决定本轮候选", async () => {
  const result = await runEmailAutomationCycle({
    config: getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" }),
    async scan() {
      database.insertCandidate(input("tie-low-relevance", 80, 10));
      database.insertCandidate(input("tie-high-relevance", 80, 90));
      return {
        discovered: 2,
        inserted: 2,
        eligibleCandidateIds: ["tie-low-relevance", "tie-high-relevance"].map((externalId) => (
          database.getCandidateBySourceKey("ptt", externalId)!.id
        )),
        blocked: 0,
        errors: [],
      };
    },
    async deliver() {
      return { status: "idle" as const };
    },
  });

  assert.equal(result.queuedCandidate?.externalId, "tie-high-relevance");
});

test("缺少授权码时仍扫描但不排队也不触发投递", async () => {
  let deliveryRuns = 0;
  const result = await runEmailAutomationCycle({
    config: getEmailDeliveryConfig({}),
    async scan() {
      database.insertCandidate(input("cycle-no-config", 91));
      return {
        discovered: 1,
        inserted: 1,
        eligibleCandidateIds: [database.getCandidateBySourceKey("ptt", "cycle-no-config")!.id],
        blocked: 0,
        errors: [],
      };
    },
    async deliver() {
      deliveryRuns += 1;
      return { status: "idle" as const };
    },
  });

  assert.equal(result.status, "configuration_required");
  assert.equal(deliveryRuns, 0);
  assert.equal(database.listEmailDeliveriesForCandidate(
    database.getCandidateBySourceKey("ptt", "cycle-no-config")!.id,
  ).length, 0);
});
