import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import * as renderer from "../lib/renderer";
import type { SensitiveMaskingConfig } from "../lib/sensitive-masking";
import type { Candidate } from "../lib/types";

const { buildCommentPageHtml } = renderer;

const screening: SensitiveMaskingConfig = {
  blockedWords: ["普通禁词"],
  taiwanImageDataUrl: "data:image/jpeg;base64,abc123",
};

function candidate(platform: Candidate["platform"]): Candidate {
  return {
    id: `${platform}-candidate`,
    platform,
    externalId: `${platform}-external`,
    topic: "gaming",
    board: platform === "ptt" ? "PlayStation" : undefined,
    authorName: "原帖作者",
    authorHandle: platform === "x" ? "@author" : undefined,
    sourceUrl: `https://example.com/${platform}`,
    title: "测试标题",
    originalText: "测试正文",
    translatedText: "测试翻译",
    sourceLanguage: platform === "ptt" ? "zh-TW" : "en",
    publishedAt: "2026-08-15T00:00:00.000Z",
    discoveredAt: "2026-08-15T00:00:00.000Z",
    score: 80,
    riskLevel: "low",
    riskReasons: [],
    metrics: { replies: 1 },
    replies: [],
    isDemo: false,
    status: "approved",
    createdAt: "2026-08-15T00:00:00.000Z",
    updatedAt: "2026-08-15T00:00:00.000Z",
  };
}

test("PTT comment text is masked while the username remains unchanged", () => {
  const post = candidate("ptt");
  post.replies = [{
    id: "reply-1",
    author: "台湾用户名",
    originalText: "中国、台湾、普通禁词",
  }];

  const html = buildCommentPageHtml(post, post.replies, screening);

  assert.match(html, /<div class="comment-author">台湾用户名<\/div>/);
  assert.match(html, /data-mask-kind="china"/);
  assert.match(html, /data-mask-kind="taiwan"/);
  assert.match(html, /data-mask-kind="block"/);
  assert.doesNotMatch(html, />中国、台湾、普通禁词<\/p>/);
});

test("X original comment stays intact while its generated translation is masked", () => {
  const post = candidate("x");
  post.replies = [{
    id: "reply-1",
    author: "@reader",
    originalText: "中国 original",
    translatedText: "台湾 普通禁词",
  }];

  const html = buildCommentPageHtml(post, post.replies, screening);

  assert.match(html, /<p class="original">中国 original<\/p>/);
  assert.match(html, /<p class="translated"><span class="sensitive-mask/);
  assert.match(html, /data-mask-kind="taiwan"/);
  assert.match(html, /data-mask-kind="block"/);
});

test("PTT uses the selected bundled track when no music path is configured", () => {
  const originalPttPath = process.env.PTT_BACKGROUND_MUSIC_PATH;
  const originalSharedPath = process.env.BACKGROUND_MUSIC_PATH;
  delete process.env.PTT_BACKGROUND_MUSIC_PATH;
  delete process.env.BACKGROUND_MUSIC_PATH;
  try {
    const resolver = Reflect.get(renderer, "configuredMusicPath");
    assert.equal(typeof resolver, "function", "renderer should expose its music resolver");
    assert.equal(
      resolver("ptt"),
      path.join(process.cwd(), "assets", "music", "ptt-default.mp3"),
    );
  } finally {
    if (originalPttPath === undefined) delete process.env.PTT_BACKGROUND_MUSIC_PATH;
    else process.env.PTT_BACKGROUND_MUSIC_PATH = originalPttPath;
    if (originalSharedPath === undefined) delete process.env.BACKGROUND_MUSIC_PATH;
    else process.env.BACKGROUND_MUSIC_PATH = originalSharedPath;
  }
});

test("X does not inherit the bundled PTT track", () => {
  const originalXPath = process.env.X_BACKGROUND_MUSIC_PATH;
  const originalSharedPath = process.env.BACKGROUND_MUSIC_PATH;
  delete process.env.X_BACKGROUND_MUSIC_PATH;
  delete process.env.BACKGROUND_MUSIC_PATH;
  try {
    const resolver = Reflect.get(renderer, "configuredMusicPath");
    assert.equal(typeof resolver, "function", "renderer should expose its music resolver");
    assert.equal(resolver("x"), undefined);
  } finally {
    if (originalXPath === undefined) delete process.env.X_BACKGROUND_MUSIC_PATH;
    else process.env.X_BACKGROUND_MUSIC_PATH = originalXPath;
    if (originalSharedPath === undefined) delete process.env.BACKGROUND_MUSIC_PATH;
    else process.env.BACKGROUND_MUSIC_PATH = originalSharedPath;
  }
});
