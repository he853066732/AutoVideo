import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import type { CandidateInput } from "../lib/types";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "xptt-source-policy-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
process.env.PTT_MIN_HOT_SCORE = "55";
process.env.PTT_MIN_COMMENTS = "10";
delete process.env.ENABLE_X_PIPELINE;

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

function candidate(platform: "x" | "ptt", externalId: string): CandidateInput {
  return {
    platform,
    externalId,
    topic: "tech",
    board: platform === "ptt" ? "MobileComm" : undefined,
    authorName: "tester",
    sourceUrl: platform === "ptt" ? "https://www.ptt.cc/test" : "https://x.com/test",
    title: `${platform} candidate`,
    originalText: "original",
    translatedText: "translated",
    sourceLanguage: platform === "ptt" ? "zh-Hant" : "en",
    publishedAt: "2026-08-15T00:00:00.000Z",
    score: 80,
    riskLevel: "low",
    riskReasons: [],
    metrics: {},
    replies: Array.from({ length: 10 }, (_, index) => ({
      id: `${externalId}-reply-${index}`,
      author: `user-${index}`,
      originalText: `评论 ${index}`,
    })),
  };
}

test("工作台默认隐藏历史 X 候选，但不删除数据", () => {
  database.insertCandidate(candidate("x", "x-hidden"));
  database.insertCandidate(candidate("ptt", "ptt-visible"));

  assert.deepEqual(database.listCandidates().map((item) => item.platform), ["ptt"]);
  const xRow = database.getDatabase()
    .prepare("SELECT COUNT(*) AS count FROM source_posts WHERE platform = 'x'")
    .get() as { count: number };
  assert.equal(Number(xRow.count), 1);
});

test("正文抓取前只排除已经完成投递或发布的 PTT 帖子", () => {
  database.insertCandidate(candidate("ptt", "ptt-prefilter-pending"));
  database.insertCandidate(candidate("ptt", "ptt-prefilter-emailed"));
  database.insertCandidate(candidate("ptt", "ptt-prefilter-published"));
  database.insertCandidate(candidate("x", "x-prefilter-ignored"));
  database.updateCandidate(
    database.getCandidateBySourceKey("ptt", "ptt-prefilter-emailed")!.id,
    { status: "emailed" },
  );
  database.updateCandidate(
    database.getCandidateBySourceKey("ptt", "ptt-prefilter-published")!.id,
    { status: "published" },
  );
  const listProcessedPttExternalIds = Reflect.get(database, "listProcessedPttExternalIds") as
    | (() => Set<string>)
    | undefined;

  assert.equal(typeof listProcessedPttExternalIds, "function");
  const processed = listProcessedPttExternalIds!();
  assert.equal(processed.has("ptt-prefilter-pending"), false);
  assert.equal(processed.has("ptt-prefilter-emailed"), true);
  assert.equal(processed.has("ptt-prefilter-published"), true);
  assert.equal(processed.has("x-prefilter-ignored"), false);
});

test("重复扫描会刷新 PTT 候选的评论热度、评论内容和相关性指标", () => {
  const first = {
    ...candidate("ptt", "ptt-ranking-refresh"),
    score: 55,
    metrics: { pushes: 12 },
  };
  const refreshed = {
    ...first,
    score: 82,
    metrics: { pushes: 12, hotScore: 70, mainlandRelevance: 80 },
    replies: Array.from({ length: 12 }, (_, index) => ({
      id: `ptt-ranking-refresh-new-reply-${index}`,
      author: `new-user-${index}`,
      originalText: `新评论 ${index}`,
    })),
  };

  assert.equal(database.insertCandidate(first), true);
  assert.equal(database.insertCandidate(refreshed), false);
  const stored = database.getDatabase()
    .prepare("SELECT score, metrics_json, replies_json FROM source_posts WHERE platform = 'ptt' AND external_id = ?")
    .get(first.externalId) as { score: number; metrics_json: string; replies_json: string };

  assert.equal(Number(stored.score), 82);
  assert.deepEqual(JSON.parse(stored.metrics_json), refreshed.metrics);
  assert.deepEqual(JSON.parse(stored.replies_json), refreshed.replies);
});

test("工作台隐藏低于最低热度的历史 PTT 候选但不删除记录", () => {
  const belowThreshold = {
    ...candidate("ptt", "ptt-below-minimum-hot-score"),
    score: 99,
    metrics: { hotScore: 54, mainlandRelevance: 100 },
  };
  const atThreshold = {
    ...candidate("ptt", "ptt-at-minimum-hot-score"),
    score: 55,
    metrics: { hotScore: 55, mainlandRelevance: 0 },
  };

  assert.equal(database.insertCandidate(belowThreshold), true);
  assert.equal(database.insertCandidate(atThreshold), true);

  const visibleIds = database.listCandidates(100).map((item) => item.externalId);
  assert.equal(visibleIds.includes(belowThreshold.externalId), false);
  assert.equal(visibleIds.includes(atThreshold.externalId), true);

  const stored = database.getDatabase()
    .prepare("SELECT COUNT(*) AS count FROM source_posts WHERE external_id = ?")
    .get(belowThreshold.externalId) as { count: number };
  assert.equal(Number(stored.count), 1);
});

test("工作台隐藏高热度但零评论的历史 PTT 候选且不删除记录", () => {
  const zeroCommentCandidate = {
    ...candidate("ptt", "ptt-zero-comment-hidden"),
    score: 90,
    metrics: { hotScore: 90, mainlandRelevance: 0 },
    replies: [],
  };

  assert.equal(database.insertCandidate(zeroCommentCandidate), true);
  assert.equal(
    database.listCandidates(100).some((item) => item.externalId === zeroCommentCandidate.externalId),
    false,
  );
  const stored = database.getDatabase()
    .prepare("SELECT COUNT(*) AS count FROM source_posts WHERE external_id = ?")
    .get(zeroCommentCandidate.externalId) as { count: number };
  assert.equal(Number(stored.count), 1);
});

test("数据库启动时会为现有 PTT 候选分别补算评论热度和大陆相关性", () => {
  const existing = {
    ...candidate("ptt", "ptt-ranking-migration"),
    title: "中国大陆手机市场新消息",
    originalText: "小米与华为都在北京发布新品",
    publishedAt: new Date().toISOString(),
    score: 1,
    metrics: { pushes: 20 },
  };
  assert.equal(database.insertCandidate(existing), true);

  database.closeDatabase();
  const stored = database.getDatabase()
    .prepare("SELECT score, metrics_json FROM source_posts WHERE platform = 'ptt' AND external_id = ?")
    .get(existing.externalId) as { score: number; metrics_json: string };
  const metrics = JSON.parse(stored.metrics_json) as {
    hotScore?: number;
    mainlandRelevance?: number;
    uniqueCommenters?: number;
    commentHeatVersion?: number;
  };

  assert.ok((metrics.mainlandRelevance ?? 0) > 0);
  assert.ok((metrics.hotScore ?? 0) > 0);
  assert.equal(Number(stored.score), Number(metrics.hotScore));
  assert.ok((metrics.uniqueCommenters ?? 0) > 0);
  assert.equal(metrics.commentHeatVersion, 1);
});

test("数据库发布入口拒绝 X 候选", () => {
  const xCandidate = database.getDatabase()
    .prepare("SELECT id FROM source_posts WHERE platform = 'x'")
    .get() as { id: string };
  assert.throws(
    () => database.queuePublications(xCandidate.id, "D:\\exports\\x"),
    /X 平台当前已阻断/,
  );
});

test("X 被关闭后，worker 不会领取历史 X 发布任务", () => {
  const previous = process.env.ENABLE_X_PIPELINE;
  process.env.ENABLE_X_PIPELINE = "1";
  try {
    const xCandidate = database.getDatabase()
      .prepare("SELECT id FROM source_posts WHERE platform = 'x'")
      .get() as { id: string };
    database.queuePublications(xCandidate.id, "D:\\exports\\x");
  } finally {
    if (previous === undefined) delete process.env.ENABLE_X_PIPELINE;
    else process.env.ENABLE_X_PIPELINE = previous;
  }

  assert.equal(database.claimNextPublication(), undefined);
});
