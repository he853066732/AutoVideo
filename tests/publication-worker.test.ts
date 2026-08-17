import assert from "node:assert/strict";
import test from "node:test";

import { publicationGuard } from "../lib/browser-publish/worker";
import type { Candidate } from "../lib/types";

const candidate = {
  id: "candidate-worker",
  platform: "ptt",
  externalId: "worker-test",
  topic: "tech",
  authorName: "tester",
  sourceUrl: "https://www.ptt.cc/worker-test",
  title: "发布 worker 测试",
  originalText: "原文",
  translatedText: "譯文",
  sourceLanguage: "zh-Hant",
  publishedAt: "2026-08-15T00:00:00.000Z",
  score: 80,
  riskLevel: "low",
  riskReasons: [],
  metrics: {},
  replies: [],
  status: "publishing",
  createdAt: "2026-08-15T00:00:00.000Z",
  updatedAt: "2026-08-15T00:00:00.000Z",
} satisfies Candidate;

test("演示内容默认禁止进入真实平台", () => {
  assert.equal(publicationGuard({ ...candidate, isDemo: true }, false), "演示内容禁止自动发布");
});

test("真实内容且发布包存在时允许发布", () => {
  assert.equal(publicationGuard(candidate, false), undefined);
  assert.equal(publicationGuard({ ...candidate, isDemo: true }, true), undefined);
});
