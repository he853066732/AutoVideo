import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DEFAULT_PTT_MIN_HOT_SCORE,
  parsePttMinimumHotScore,
  passesPttMinimumHotScore,
} from "../lib/hot-threshold";
import type { CandidateInput } from "../lib/types";

function pttCandidate(score: number, hotScore?: number): CandidateInput {
  return {
    platform: "ptt",
    externalId: "threshold-test",
    topic: "general",
    board: "Gossiping",
    authorName: "tester",
    sourceUrl: "https://www.ptt.cc/test",
    title: "test",
    originalText: "test",
    translatedText: "test",
    sourceLanguage: "zh-Hant",
    publishedAt: "2026-08-16T00:00:00.000Z",
    score,
    riskLevel: "low",
    riskReasons: [],
    metrics: hotScore === undefined ? {} : { hotScore, mainlandRelevance: 100 },
    replies: Array.from({ length: 10 }, (_, index) => ({
      id: `reply-${index}`,
      author: `user-${index}`,
      originalText: `评论 ${index}`,
    })),
  };
}

test("PTT 最低热度默认值和非法配置都回退到 65", () => {
  assert.equal(DEFAULT_PTT_MIN_HOT_SCORE, 65);
  assert.equal(parsePttMinimumHotScore(undefined), 65);
  assert.equal(parsePttMinimumHotScore(""), 65);
  assert.equal(parsePttMinimumHotScore("not-a-number"), 65);
});

test("PTT 最低热度配置可关闭、取整并限制在 0 到 99", () => {
  assert.equal(parsePttMinimumHotScore("0"), 0);
  assert.equal(parsePttMinimumHotScore("54.6"), 55);
  assert.equal(parsePttMinimumHotScore("-5"), 0);
  assert.equal(parsePttMinimumHotScore("120"), 99);
});

test("最低热度只看原始热度，不能被大陆相关综合分救回", () => {
  assert.equal(passesPttMinimumHotScore(pttCandidate(99, 54), 55), false);
  assert.equal(passesPttMinimumHotScore(pttCandidate(55, 55), 55), true);
  assert.equal(passesPttMinimumHotScore(pttCandidate(54, 54), 0), true);
});

test("旧候选没有原始热度时兼容性回退到已有分数", () => {
  assert.equal(passesPttMinimumHotScore(pttCandidate(54), 55), false);
  assert.equal(passesPttMinimumHotScore(pttCandidate(55), 55), true);
});

test("PTT 评论门槛默认十条并规范化到 0 到 100", async () => {
  const thresholdModule = await import("../lib/hot-threshold") as unknown as {
    DEFAULT_PTT_MIN_COMMENTS?: number;
    parsePttMinimumComments?: (value: string | undefined) => number;
  };
  assert.equal(thresholdModule.DEFAULT_PTT_MIN_COMMENTS, 10);
  assert.equal(typeof thresholdModule.parsePttMinimumComments, "function");
  assert.equal(thresholdModule.parsePttMinimumComments!(undefined), 10);
  assert.equal(thresholdModule.parsePttMinimumComments!("not-a-number"), 10);
  assert.equal(thresholdModule.parsePttMinimumComments!("0"), 0);
  assert.equal(thresholdModule.parsePttMinimumComments!("9.6"), 10);
  assert.equal(thresholdModule.parsePttMinimumComments!("120"), 100);
});

test("PTT 论坛预筛热度默认十并支持关闭和边界规范化", async () => {
  const thresholdModule = await import("../lib/hot-threshold") as unknown as {
    DEFAULT_PTT_MIN_FORUM_HEAT?: number;
    parsePttMinimumForumHeat?: (value: string | undefined) => number;
  };
  assert.equal(thresholdModule.DEFAULT_PTT_MIN_FORUM_HEAT, 10);
  assert.equal(typeof thresholdModule.parsePttMinimumForumHeat, "function");
  assert.equal(thresholdModule.parsePttMinimumForumHeat!(undefined), 10);
  assert.equal(thresholdModule.parsePttMinimumForumHeat!("invalid"), 10);
  assert.equal(thresholdModule.parsePttMinimumForumHeat!("0"), 0);
  assert.equal(thresholdModule.parsePttMinimumForumHeat!("9.6"), 10);
  assert.equal(thresholdModule.parsePttMinimumForumHeat!("120"), 100);
});

test("PTT 热度与可展示评论数必须同时达标", async () => {
  const thresholdModule = await import("../lib/hot-threshold") as unknown as {
    passesPttMinimumActivity?: (
      candidate: CandidateInput,
      minimumHotScore: number,
      minimumComments: number,
    ) => boolean;
  };
  assert.equal(typeof thresholdModule.passesPttMinimumActivity, "function");

  const noComments = { ...pttCandidate(80, 80), replies: [] };
  assert.equal(thresholdModule.passesPttMinimumActivity!(noComments, 65, 10), false);
  assert.equal(thresholdModule.passesPttMinimumActivity!(pttCandidate(64, 64), 65, 10), false);
  assert.equal(thresholdModule.passesPttMinimumActivity!(pttCandidate(65, 65), 65, 10), true);
  assert.equal(thresholdModule.passesPttMinimumActivity!(noComments, 0, 0), true);
});

test("手动扫描和定时扫描都会读取本机 env.local 中的活动门槛", () => {
  const packageJson = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { scripts: Record<string, string> };

  assert.match(packageJson.scripts["pipeline:scan"], /--env-file-if-exists=.env\.local/);
  assert.match(packageJson.scripts.scheduler, /--env-file-if-exists=.env\.local/);
});
