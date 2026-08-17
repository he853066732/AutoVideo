import assert from "node:assert/strict";
import test from "node:test";

import { calculateHotScore, moderateContent } from "../lib/scoring";
import {
  calculateReadingPageDuration,
  calculateVideoDuration,
  paginateComments,
} from "../lib/video-timeline";

test("high-velocity verified posts score above quiet posts", () => {
  const hot = calculateHotScore({
    metrics: { likes: 8000, reposts: 1200, replies: 400 },
    ageMinutes: 35,
    accountWeight: 1,
    topic: "tech",
  });
  const quiet = calculateHotScore({
    metrics: { likes: 10, reposts: 1, replies: 2 },
    ageMinutes: 240,
    accountWeight: 0.5,
    topic: "tech",
  });
  assert.ok(hot > quiet);
  assert.ok(hot <= 99);
});

test("综合热门看板不会因为主题分类被额外扣分", () => {
  const input = {
    metrics: { pushes: 30 },
    ageMinutes: 45,
    accountWeight: 0.7,
  };
  const tech = calculateHotScore({ ...input, topic: "tech" });
  const general = calculateHotScore({ ...input, topic: "general" as never });

  assert.equal(general, tech);
});

test("PTT 评论热度返回五项实际互动指标", async () => {
  const scoringModule = await import("../lib/scoring") as unknown as {
    calculatePttCommentHeat?: (input: {
      comments: Array<{ author: string; text: string }>;
      ageMinutes: number;
    }) => {
      score: number;
      totalComments: number;
      uniqueCommenters: number;
      commentsPerHour: number;
      averageCommentLength: number;
      repetitionRate: number;
    };
  };
  assert.equal(typeof scoringModule.calculatePttCommentHeat, "function");
  assert.deepEqual(scoringModule.calculatePttCommentHeat!({ comments: [], ageMinutes: 60 }), {
    score: 0,
    totalComments: 0,
    uniqueCommenters: 0,
    commentsPerHour: 0,
    averageCommentLength: 0,
    repetitionRate: 0,
  });

  const result = scoringModule.calculatePttCommentHeat!({
    ageMinutes: 60,
    comments: [
      { author: "user-a", text: "甲乙" },
      { author: "user-b", text: "甲，乙！" },
      { author: "user-a", text: "甲乙丙丁" },
      { author: "user-c", text: "甲乙丙丁戊己" },
    ],
  });
  assert.equal(result.score, 37);
  assert.equal(result.totalComments, 4);
  assert.equal(result.uniqueCommenters, 3);
  assert.equal(result.commentsPerHour, 4);
  assert.equal(result.averageCommentLength, 3.5);
  assert.equal(result.repetitionRate, 0.25);
});

test("同评论数和时长下，更多真人、较长且不重复的评论热度更高", async () => {
  const scoringModule = await import("../lib/scoring") as unknown as {
    calculatePttCommentHeat?: (input: {
      comments: Array<{ author: string; text: string }>;
      ageMinutes: number;
    }) => { score: number; repetitionRate: number };
  };
  assert.equal(typeof scoringModule.calculatePttCommentHeat, "function");
  const varied = scoringModule.calculatePttCommentHeat!({
    ageMinutes: 60,
    comments: Array.from({ length: 10 }, (_, index) => ({
      author: `user-${index}`,
      text: `这是第${index}条有具体观点的正常评论内容`,
    })),
  });
  const repeated = scoringModule.calculatePttCommentHeat!({
    ageMinutes: 60,
    comments: Array.from({ length: 10 }, () => ({ author: "same-user", text: "推" })),
  });

  assert.equal(varied.repetitionRate, 0);
  assert.equal(repeated.repetitionRate, 0.9);
  assert.ok(varied.score > repeated.score);
});

test("content policy keeps ordinary game discussion and flags piracy", () => {
  assert.equal(moderateContent("新的合作游戏补丁本周发布").passed, true);
  const blocked = moderateContent("这里提供破解版本和盗版下载，还有磁力链接");
  assert.equal(blocked.passed, false);
  assert.ok(blocked.reasons.includes("盗版或作弊风险"));
});

test("PTT privacy scan catches IP addresses", () => {
  const result = moderateContent("※ 發信站: 批踢踢實業坊 192.168.1.2");
  assert.equal(result.riskLevel, "medium");
  assert.ok(result.reasons.includes("疑似IP地址"));
});

test("comment pages stop at 100 items", () => {
  const pages = paginateComments(Array.from({ length: 107 }, (_, index) => index), 10);
  assert.equal(pages.length, 10);
  assert.equal(pages.flat().length, 100);
});

const timingOptions = {
  charactersPerSecond: 10,
  baseSeconds: 1.5,
  perAdditionalItemSeconds: 0.35,
  minimumSeconds: 4,
  maximumSeconds: 20,
};

test("页面阅读时长随可读字符和内容条数增长", () => {
  assert.equal(calculateReadingPageDuration(["短評"], timingOptions), 4);
  assert.equal(
    calculateReadingPageDuration(["甲".repeat(50), "乙".repeat(50)], timingOptions),
    12,
  );
});

test("页面阅读时长忽略长网址并执行最长时间保护", () => {
  assert.equal(
    calculateReadingPageDuration(
      [`https://example.com/${"path".repeat(100)}`],
      { ...timingOptions, minimumSeconds: 1 },
    ),
    2,
  );
  assert.equal(calculateReadingPageDuration(["長".repeat(1_000)], timingOptions), 20);
});

test("视频总时长累加每一页的独立阅读时长", () => {
  assert.equal(calculateVideoDuration(5, [4, 6.5, 8]), 23.5);
});

test("受限的原帖总时长按各分页阅读量同比分配", async () => {
  const timelineModule = await import("../lib/video-timeline") as unknown as {
    distributePageDuration?: (
      preferredPageSeconds: number[],
      limitedTotalSeconds: number,
    ) => number[];
  };
  assert.equal(typeof timelineModule.distributePageDuration, "function");
  assert.deepEqual(timelineModule.distributePageDuration!([10, 20, 30], 30), [5, 10, 15]);
  assert.deepEqual(timelineModule.distributePageDuration!([], 20), []);
  assert.deepEqual(timelineModule.distributePageDuration!([-5, 0], 20), [0, 0]);
});

test("低于五分钟的逐页时间线保持不变", async () => {
  const timelineModule = await import("../lib/video-timeline") as unknown as {
    limitVideoPageDurations?: (
      sourcePageSeconds: number,
      commentPageSeconds: number[],
      maximumSeconds: number,
    ) => {
      sourcePageSeconds: number;
      commentPageSeconds: number[];
      duration: number;
    };
  };
  assert.equal(typeof timelineModule.limitVideoPageDurations, "function");
  assert.deepEqual(
    timelineModule.limitVideoPageDurations!(5, [4, 6.5, 8], 300),
    { sourcePageSeconds: 5, commentPageSeconds: [4, 6.5, 8], duration: 23.5 },
  );
});

test("过长的逐页时间线按比例压缩且总时长不超过五分钟", async () => {
  const timelineModule = await import("../lib/video-timeline") as unknown as {
    limitVideoPageDurations?: (
      sourcePageSeconds: number,
      commentPageSeconds: number[],
      maximumSeconds: number,
    ) => {
      sourcePageSeconds: number;
      commentPageSeconds: number[];
      duration: number;
    };
  };
  assert.equal(typeof timelineModule.limitVideoPageDurations, "function");
  const limited = timelineModule.limitVideoPageDurations!(30, Array(17).fill(20), 300);

  assert.equal(limited.duration, 300);
  assert.ok(calculateVideoDuration(
    limited.sourcePageSeconds,
    limited.commentPageSeconds,
  ) <= 300 + Number.EPSILON * 300);
  assert.ok(limited.sourcePageSeconds > 0);
  assert.ok(limited.commentPageSeconds.every((seconds) => seconds > 0));
  assert.ok(
    Math.abs(limited.sourcePageSeconds / limited.commentPageSeconds[0] - 1.5) < 1e-10,
    "压缩后应保持原帖页与评论页的相对阅读时间",
  );
});
