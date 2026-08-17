import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import type { CandidateInput } from "../lib/types";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "xptt-email-database-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
process.env.PTT_MIN_HOT_SCORE = "0";
process.env.PTT_MIN_COMMENTS = "0";

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

function input(externalId: string, score: number, overrides: Partial<CandidateInput> = {}): CandidateInput {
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
    metrics: { hotScore: score },
    replies: [],
    ...overrides,
  };
}

function storedCandidate(externalId: string) {
  const row = database.getDatabase()
    .prepare("SELECT id FROM source_posts WHERE external_id = ?")
    .get(externalId) as { id: string };
  return database.getCandidate(row.id)!;
}

test("同一候选重复加入邮箱队列只保留一条投递", () => {
  database.insertCandidate(input("mail-unique", 80));
  const candidate = storedCandidate("mail-unique");
  database.updateCandidate(candidate.id, { status: "rendered" });

  assert.equal(database.queueEmailDelivery(candidate.id, "853066732@qq.com"), true);
  assert.equal(database.queueEmailDelivery(candidate.id, "853066732@qq.com"), false);
  assert.equal(database.listEmailDeliveriesForCandidate(candidate.id).length, 1);
  assert.equal(database.getCandidate(candidate.id)?.status, "email_queued");
});

test("邮件任务只能领取一次且成功后候选标记为已发邮箱", () => {
  const candidate = storedCandidate("mail-unique");
  const claimed = database.claimNextEmailDelivery();
  assert.ok(claimed);
  assert.equal(claimed.candidateId, candidate.id);
  assert.equal(claimed.attemptCount, 1);
  assert.equal(database.claimNextEmailDelivery(), undefined);

  database.updateEmailDelivery(claimed.id, { status: "sent", sentAt: new Date().toISOString() });
  assert.equal(database.getCandidate(candidate.id)?.status, "emailed");
});

test("失败邮件最多自动重试三次", () => {
  database.insertCandidate(input("mail-retry", 81));
  const candidate = storedCandidate("mail-retry");
  database.updateCandidate(candidate.id, {
    status: "rendered",
    videoPath: "/generated/mail-retry/video.mp4",
    screenshotPath: "/generated/mail-retry/poster.png",
    verticalVideoPath: "/generated/mail-retry/video-vertical.mp4",
    verticalScreenshotPath: "/generated/mail-retry/poster-vertical.png",
  });
  database.queueEmailDelivery(candidate.id, "853066732@qq.com");

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const claimed = database.claimNextEmailDelivery();
    assert.ok(claimed);
    assert.equal(claimed.attemptCount, attempt);
    database.updateEmailDelivery(claimed.id, { status: "failed", lastError: `失败${attempt}` });
    assert.equal(database.requeueFailedEmailDeliveries(), attempt < 3 ? 1 : 0);
  }
  assert.equal(database.claimNextEmailDelivery(), undefined);
  assert.equal(database.getCandidate(candidate.id)?.status, "rendered");
});

test("自动选帖只选择本轮最高分真实 PTT 且排除已有投递", () => {
  const since = new Date(Date.now() - 1_000).toISOString();
  database.insertCandidate(input("mail-low", 60));
  database.insertCandidate(input("mail-top", 95));
  database.insertCandidate(input("mail-demo", 99, { isDemo: true }));
  database.insertCandidate(input("mail-x", 99, {
    platform: "x",
    board: undefined,
    sourceUrl: "https://x.com/mail-x",
  }));

  assert.equal(database.findTopNewPttCandidateSince(since)?.externalId, "mail-top");
  const top = storedCandidate("mail-top");
  database.queueEmailDelivery(top.id, "853066732@qq.com");
  assert.equal(database.findTopNewPttCandidateSince(since)?.externalId, "mail-low");
});
