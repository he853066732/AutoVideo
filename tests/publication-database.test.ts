import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import type { CandidateInput } from "../lib/types";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "xptt-publication-test-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
process.env.PTT_MIN_COMMENTS = "0";

after(() => {
  const close = Reflect.get(database, "closeDatabase") as (() => void) | undefined;
  close?.();
  rmSync(tempDir, { recursive: true, force: true });
});

const input: CandidateInput = {
  platform: "ptt",
  externalId: "db-test-1",
  topic: "gaming",
  board: "C_Chat",
  authorName: "tester",
  sourceUrl: "https://www.ptt.cc/bbs/C_Chat/M.test.html",
  title: "数据库发布任务测试",
  originalText: "原文",
  translatedText: "繁體中文",
  sourceLanguage: "zh-Hant",
  publishedAt: "2026-08-15T00:00:00.000Z",
  score: 88,
  riskLevel: "low",
  riskReasons: [],
  metrics: { pushes: 10 },
  replies: [],
};

test("重复入队仍只有三个任务，且候选内容处于 publishing", () => {
  assert.equal(database.insertCandidate(input), true);
  const candidate = database.listCandidates().find((item) => item.externalId === input.externalId);
  assert.ok(candidate);
  database.updateCandidate(candidate.id, { status: "rendered" });

  database.queuePublications(candidate.id, "D:\\exports\\candidate");
  database.queuePublications(candidate.id, "D:\\exports\\candidate");

  assert.equal(database.listPublicationsForCandidate(candidate.id).length, 3);
  assert.equal(database.getCandidate(candidate.id)?.status, "publishing");
});

test("每个发布任务只会被领取一次，三个平台完成后才标记 published", () => {
  const candidate = database.listCandidates().find((item) => item.externalId === input.externalId);
  assert.ok(candidate);
  const claimed = [
    database.claimNextPublication(),
    database.claimNextPublication(),
    database.claimNextPublication(),
  ];
  assert.ok(claimed.every(Boolean));
  assert.equal(new Set(claimed.map((item) => item?.id)).size, 3);
  assert.equal(database.claimNextPublication(), undefined);

  database.updatePublication(claimed[0]!.id, { status: "submitted" });
  database.updatePublication(claimed[1]!.id, { status: "published" });
  assert.equal(database.getCandidate(candidate.id)?.status, "publishing");
  database.updatePublication(claimed[2]!.id, { status: "submitted" });
  assert.equal(database.getCandidate(candidate.id)?.status, "published");
});

test("登录完成可安全续跑，普通失败有限重试，但提交结果不明绝不重投", () => {
  database.insertCandidate({ ...input, externalId: "db-test-2" });
  const candidate = database.listCandidates().find((item) => item.externalId === "db-test-2");
  assert.ok(candidate);
  database.updateCandidate(candidate.id, { status: "rendered" });
  database.queuePublications(candidate.id, "D:\\exports\\candidate-2");
  const tasks = database.listPublicationsForCandidate(candidate.id);
  const bilibili = tasks.find((task) => task.platform === "bilibili")!;
  const douyin = tasks.find((task) => task.platform === "douyin")!;
  const wechat = tasks.find((task) => task.platform === "wechat_channels")!;
  database.updatePublication(bilibili.id, { status: "awaiting_login" });
  database.updatePublication(douyin.id, { status: "failed" });
  database.updatePublication(wechat.id, { status: "action_required" });

  assert.equal(database.requeueAwaitingLoginPublications("bilibili"), 1);
  assert.equal(database.requeueFailedPublications(0), 1);
  const afterRetry = database.listPublicationsForCandidate(candidate.id);
  assert.equal(afterRetry.find((task) => task.id === bilibili.id)?.status, "queued");
  assert.equal(afterRetry.find((task) => task.id === douyin.id)?.status, "queued");
  assert.equal(afterRetry.find((task) => task.id === wechat.id)?.status, "action_required");
});
