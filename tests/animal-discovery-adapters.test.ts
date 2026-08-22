import assert from "node:assert/strict";
import test from "node:test";

import type { AnimalDiscoverySource } from "../lib/animal-video/types";
import {
  discoverBrowserVideos,
  discoverYouTubeVideos,
} from "../lib/animal-video/discovery";

const youtubeSource: AnimalDiscoverySource = {
  id: "youtube-source",
  platform: "youtube",
  kind: "keyword",
  queryOrUrl: "cute cats",
  enabled: true,
  intervalMinutes: 60,
  maxResults: 10,
  priority: 0,
  status: "ready",
  failureCount: 0,
  nextRunAt: "2026-08-22T00:00:00.000Z",
  createdAt: "2026-08-22T00:00:00.000Z",
  updatedAt: "2026-08-22T00:00:00.000Z",
};

test("YouTube 搜索结果会映射为规范候选链接", async () => {
  const result = await discoverYouTubeVideos(youtubeSource, {
    apiKey: "test-key",
    fetch: async () => new Response(JSON.stringify({
      nextPageToken: "next-page",
      items: [{
        id: { videoId: "cat-123" },
        snippet: {
          title: "A cute cat",
          channelTitle: "Cat Home",
          channelId: "channel-1",
          publishedAt: "2026-08-21T00:00:00Z",
          thumbnails: { medium: { url: "https://example.com/cat.jpg" } },
        },
      }],
    }), { status: 200 }),
  });

  assert.equal(result.nextCursor, "next-page");
  assert.deepEqual(result.items[0], {
    sourceUrl: "https://www.youtube.com/watch?v=cat-123",
    title: "A cute cat",
    creatorName: "Cat Home",
    creatorHandle: "channel-1",
    thumbnailUrl: "https://example.com/cat.jpg",
    publishedAt: "2026-08-21T00:00:00Z",
    discoveryMethod: "youtube_api",
  });
});

test("浏览器发现只保留可见的平台视频链接", async () => {
  const result = await discoverBrowserVideos({ ...youtubeSource, platform: "tiktok" }, {
    loadPage: async () => ({
      title: "TikTok search",
      antiAutomationDetected: false,
      links: [
        { href: "https://www.tiktok.com/@cats/video/741234567890", text: "Cute kittens", visible: true },
        { href: "https://www.tiktok.com/login", text: "登录", visible: true },
        { href: "https://www.tiktok.com/@cats/video/hidden", text: "Hidden", visible: false },
      ],
    }),
  });

  assert.deepEqual(result.items, [{
    sourceUrl: "https://www.tiktok.com/@cats/video/741234567890",
    title: "Cute kittens",
    creatorName: "未知作者",
    discoveryMethod: "browser",
  }]);
});

test("浏览器发现会先按正常跳转解析分享短链", async () => {
  const result = await discoverBrowserVideos({ ...youtubeSource, platform: "tiktok" }, {
    loadPage: async () => ({
      title: "TikTok search",
      antiAutomationDetected: false,
      links: [{ href: "https://vm.tiktok.com/short-cat", text: "Cute kittens", visible: true }],
    }),
    resolveUrl: async () => "https://www.tiktok.com/@cats/video/741234567891",
  });

  assert.equal(result.items[0]?.sourceUrl, "https://www.tiktok.com/@cats/video/741234567891");
});
