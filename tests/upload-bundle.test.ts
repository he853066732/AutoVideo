import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { createUploadBundle } from "../lib/publishers";
import type { Candidate, CandidateInput } from "../lib/types";

const originalCwd = process.cwd();
const tempDir = mkdtempSync(path.join(os.tmpdir(), "xptt-dual-bundle-"));
process.chdir(tempDir);
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "data", "test.db");

after(() => {
  database.closeDatabase();
  process.chdir(originalCwd);
  rmSync(tempDir, { recursive: true, force: true });
});

const input: CandidateInput = {
  platform: "ptt",
  externalId: "dual-bundle",
  topic: "tech",
  board: "MobileComm",
  authorName: "tester",
  sourceUrl: "https://www.ptt.cc/dual-bundle",
  title: "[新聞] 中國與台灣新機",
  originalText: "原文",
  translatedText: "繁體中文",
  sourceLanguage: "zh-Hant",
  publishedAt: "2026-08-15T00:00:00.000Z",
  score: 80,
  riskLevel: "low",
  riskReasons: [],
  metrics: {},
  replies: [],
};

test("上传包封面始终使用横竖视频首屏", () => {
  database.insertCandidate(input);
  const candidate = database.getDatabase()
    .prepare("SELECT id FROM source_posts WHERE external_id = ?")
    .get(input.externalId) as { id: string };
  const generatedDir = path.join(tempDir, "public", "generated", candidate.id);
  mkdirSync(generatedDir, { recursive: true });
  for (const [name, contents] of [
    ["video.mp4", "landscape-video"],
    ["video-vertical.mp4", "portrait-video"],
    ["poster.png", "landscape-cover"],
    ["poster-vertical.png", "portrait-cover"],
    ["cover.png", "dedicated-landscape-cover"],
    ["cover-vertical.png", "dedicated-portrait-cover"],
  ] as const) {
    writeFileSync(path.join(generatedDir, name), contents);
  }

  const update = database.updateCandidate as unknown as (
    id: string,
    changes: Partial<Pick<Candidate,
      "status" | "videoPath" | "screenshotPath" | "verticalVideoPath" | "verticalScreenshotPath"
    >>,
  ) => boolean;
  update(candidate.id, {
    status: "rendered",
    videoPath: `/generated/${candidate.id}/video.mp4`,
    screenshotPath: `/generated/${candidate.id}/poster.png`,
    verticalVideoPath: `/generated/${candidate.id}/video-vertical.mp4`,
    verticalScreenshotPath: `/generated/${candidate.id}/poster-vertical.png`,
  });

  const bundle = createUploadBundle(candidate.id);
  assert.equal(readFileSync(path.join(bundle, "video.mp4"), "utf8"), "landscape-video");
  assert.equal(readFileSync(path.join(bundle, "video-vertical.mp4"), "utf8"), "portrait-video");
  assert.equal(readFileSync(path.join(bundle, "cover.png"), "utf8"), "landscape-cover");
  assert.equal(readFileSync(path.join(bundle, "cover-vertical.png"), "utf8"), "portrait-cover");
  assert.equal(
    readFileSync(path.join(bundle, "title.txt"), "utf8"),
    "《湾湾阴间论坛热议：《大陆與島內新機》》",
  );
  assert.equal(
    readFileSync(path.join(bundle, "title-bilibili.txt"), "utf8"),
    "《湾湾阴间论坛热议：《大陆與島內新機》》",
  );
  assert.equal(
    readFileSync(path.join(bundle, "title-douyin.txt"), "utf8"),
    "《湾湾阴间论坛热议：《大陆與島內新機》》",
  );
  assert.equal(
    readFileSync(path.join(bundle, "title-wechat-channels.txt"), "utf8"),
    "《论坛热议：《大陆與島內新機》》",
  );
});

test("没有额外封面文件时同样使用视频首屏", () => {
  const legacyInput = { ...input, externalId: "legacy-cover", title: "舊封面相容" };
  database.insertCandidate(legacyInput);
  const legacy = database.getDatabase()
    .prepare("SELECT id FROM source_posts WHERE external_id = ?")
    .get(legacyInput.externalId) as { id: string };
  const generatedDir = path.join(tempDir, "public", "generated", legacy.id);
  mkdirSync(generatedDir, { recursive: true });
  for (const [name, contents] of [
    ["video.mp4", "legacy-landscape-video"],
    ["video-vertical.mp4", "legacy-portrait-video"],
    ["poster.png", "legacy-landscape-poster"],
    ["poster-vertical.png", "legacy-portrait-poster"],
  ] as const) {
    writeFileSync(path.join(generatedDir, name), contents);
  }
  database.updateCandidate(legacy.id, {
    status: "rendered",
    videoPath: `/generated/${legacy.id}/video.mp4`,
    screenshotPath: `/generated/${legacy.id}/poster.png`,
    verticalVideoPath: `/generated/${legacy.id}/video-vertical.mp4`,
    verticalScreenshotPath: `/generated/${legacy.id}/poster-vertical.png`,
  });

  const bundle = createUploadBundle(legacy.id);
  assert.equal(readFileSync(path.join(bundle, "cover.png"), "utf8"), "legacy-landscape-poster");
  assert.equal(readFileSync(path.join(bundle, "cover-vertical.png"), "utf8"), "legacy-portrait-poster");
});
