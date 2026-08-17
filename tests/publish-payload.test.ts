import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { buildPublishPayload } from "../lib/browser-publish/payload";
import type { Candidate } from "../lib/types";

const candidate: Candidate = {
  id: "candidate-1",
  platform: "ptt",
  externalId: "M.1234.A.567",
  topic: "tech",
  board: "Tech_Job",
  authorName: "tester",
  sourceUrl: "https://www.ptt.cc/bbs/Tech_Job/M.1234.A.567.html",
  title: "这是一个用于测试自动发布标题长度与平台字段的科技热门帖子",
  originalText: "原始内容",
  translatedText: "繁體中文內容，保留原帖含義並重新排版。",
  sourceLanguage: "zh-Hant",
  publishedAt: "2026-08-15T00:00:00.000Z",
  discoveredAt: "2026-08-15T00:01:00.000Z",
  score: 90,
  riskLevel: "low",
  riskReasons: [],
  metrics: { pushes: 42 },
  replies: [],
  status: "rendered",
  screenshotPath: "/generated/candidate-1.png",
  videoPath: "/generated/candidate-1.mp4",
  createdAt: "2026-08-15T00:01:00.000Z",
  updatedAt: "2026-08-15T00:02:00.000Z",
};

test("B站发布负载声明自制并使用纯正文简介", () => {
  const bundleDir = path.join("D:\\exports", "candidate-1");
  const payload = buildPublishPayload(candidate, bundleDir, "bilibili");

  assert.equal(payload.declaration, "self_made");
  assert.equal(payload.videoPath, path.join(bundleDir, "video.mp4"));
  assert.doesNotMatch(payload.description, /来源：|AI辅助翻译|#PTT/);
  assert.deepEqual(payload.tags.slice(0, 2), ["科技", "数码"]);
});

test("视频号短标题始终满足 6 到 16 个字符", () => {
  const bundleDir = path.join("D:\\exports", "candidate-1");
  const payload = buildPublishPayload(
    { ...candidate, title: "短题" },
    bundleDir,
    "wechat_channels",
  );

  assert.ok([...payload.title].length >= 6);
  assert.ok([...payload.title].length <= 16);
  assert.equal(payload.title, "《论坛热议：《短题》》");
  assert.equal(payload.declaration, "secondary_creation");
  assert.equal(payload.videoPath, path.join(bundleDir, "video-vertical.mp4"));
  assert.equal(payload.coverPath, path.join(bundleDir, "cover-vertical.png"));
});

test("抖音和视频号共用同一份竖屏母版，B站保持横屏母版", () => {
  const bundleDir = path.join("D:\\exports", "candidate-1");
  const bilibili = buildPublishPayload(candidate, bundleDir, "bilibili");
  const douyin = buildPublishPayload(candidate, bundleDir, "douyin");
  const wechat = buildPublishPayload(candidate, bundleDir, "wechat_channels");

  assert.equal(bilibili.videoPath, path.join(bundleDir, "video.mp4"));
  assert.equal(bilibili.coverPath, path.join(bundleDir, "cover.png"));
  assert.equal(douyin.videoPath, path.join(bundleDir, "video-vertical.mp4"));
  assert.equal(douyin.coverPath, path.join(bundleDir, "cover-vertical.png"));
  assert.equal(wechat.videoPath, douyin.videoPath);
  assert.equal(wechat.coverPath, douyin.coverPath);
});

test("综合热门看板使用综合资讯标签", () => {
  const bundleDir = path.join("D:\\exports", "candidate-general");
  const generalCandidate = { ...candidate, topic: "general", board: "Gossiping" } as unknown as Candidate;
  const payload = buildPublishPayload(generalCandidate, bundleDir, "bilibili");

  assert.deepEqual(payload.tags.slice(0, 2), ["热门", "资讯"]);
});

test("浏览器发布标题统一使用固定格式并清理 PTT 前缀和地区屏蔽词", () => {
  const bundleDir = path.join("D:\\exports", "candidate-title-rules");
  const payload = buildPublishPayload(
    { ...candidate, title: "Re: [新聞] 中國與台灣消息" },
    bundleDir,
    "bilibili",
  );

  assert.equal(payload.title, "《湾湾阴间论坛热议：《大陆與島內消息》》");
});

test("抖音长简介会在平台长度内截断", () => {
  const payload = buildPublishPayload(
    { ...candidate, translatedText: "長".repeat(2_000) },
    path.join("D:\\exports", "candidate-description"),
    "douyin",
  );
  assert.ok([...payload.description].length <= 1_000);
  assert.doesNotMatch(payload.description, /来源：|AI辅助翻译|#热门|#PTT/);
});

test("PTT 新闻模板会被清理为主题和正文摘要", () => {
  const payload = buildPublishPayload(
    {
      ...candidate,
      board: "Stock",
      title: "[新聞] Google DeepMind 團隊將裁員三分之一 轉",
      translatedText: [
        "文章標題 請使用 原新聞標題 勿刪減或自創標題，違者4-1處分",
        "Google DeepMind 團隊將裁員三分之一 轉向輕量級模型研發",
        "原文標題： 請勿刪減或自創標題，違者4-1處分，此行請刪除",
        "Google DeepMind 團隊將裁員三分之一 轉向輕量級模型研發",
        "原文連結： 網址超過一行，請用縮網址",
        "https://www.techritual.com/example",
        "發布時間： 請勿張貼超過3天新聞",
        "Henderson 14/08/2026",
        "記者署名：",
        "Henderson",
        "原文內容：",
        "根據報導，Google 正在調整 DeepMind 團隊的研發方向。",
        "團隊將轉向成本更低的輕量模型，並可能面臨裁員。",
      ].join("\n"),
    },
    path.join("D:\\exports", "candidate-clean-description"),
    "wechat_channels",
  );

  assert.equal(
    payload.description,
    [
      "PTT 网友热议「Google DeepMind 团队将裁员三分之一 转向轻量级模型研发」。",
      "根据报导，Google 正在调整 DeepMind 团队的研发方向。团队将转向成本更低的轻量模型，并可能面临裁员。",
    ].join("\n"),
  );
  assert.doesNotMatch(payload.description, /文章標題|原文標題|原文連結|發布時間|記者署名|請勿/);
  assert.doesNotMatch(payload.description, /techritual\.com/);
  assert.doesNotMatch(payload.description, /来源：|AI辅助翻译|#热门|#资讯|#PTT/);
});
