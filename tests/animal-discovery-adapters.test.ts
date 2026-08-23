import assert from "node:assert/strict";
import test from "node:test";

import type { AnimalDiscoverySource } from "../lib/animal-video/types";
import * as browserDiscovery from "../lib/animal-video/discovery/browser";
import {
  DiscoveryActionRequiredError,
  discoverBrowserVideos,
  discoverYouTubeVideos,
} from "../lib/animal-video/discovery";
import type { DiscoveryPageSnapshot } from "../lib/animal-video/discovery";

const youtubeSource: AnimalDiscoverySource = {
  id: "youtube-source",
  platform: "youtube",
  kind: "keyword",
  queryOrUrl: "cute cats",
  enabled: true,
  intervalMinutes: 60,
  maxResults: 10,
  minimumPopularity: 0,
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
        {
          href: "https://www.tiktok.com/@cats/video/741234567890",
          text: "Cute kittens",
          thumbnailUrl: "https://images.example.com/tiktok-cat.jpg",
          visible: true,
        },
        { href: "https://www.tiktok.com/login", text: "登录", visible: true },
        { href: "https://www.tiktok.com/@cats/video/hidden", text: "Hidden", visible: false },
      ],
    }),
  });

  assert.deepEqual(result.items, [{
    sourceUrl: "https://www.tiktok.com/@cats/video/741234567890",
    title: "Cute kittens",
    creatorName: "@cats",
    creatorHandle: "@cats",
    thumbnailUrl: "https://images.example.com/tiktok-cat.jpg",
    discoveryMethod: "browser",
  }]);
});

test("虚拟列表滚动时会累积每一屏的视频链接", async () => {
  const pages = [
    [{ href: "https://www.tiktok.com/@cats/video/1", text: "1", visible: true }],
    [{ href: "https://www.tiktok.com/@cats/video/2", text: "2", visible: true }],
    [{ href: "https://www.tiktok.com/@cats/video/3", text: "3", visible: true }],
  ];
  let index = 0;
  const collect = (browserDiscovery as unknown as {
    collectDiscoveryLinksAcrossScrolls: (options: {
      snapshot: () => Promise<Array<{ href: string; text: string; visible: boolean }>>;
      scroll: () => Promise<boolean>;
    }) => Promise<Array<{ href: string }>>;
  }).collectDiscoveryLinksAcrossScrolls;

  const links = await collect({
    snapshot: async () => pages[index] ?? [],
    scroll: async () => {
      index += 1;
      return index < pages.length;
    },
  });

  assert.deepEqual(links.map((link) => link.href), [
    "https://www.tiktok.com/@cats/video/1",
    "https://www.tiktok.com/@cats/video/2",
    "https://www.tiktok.com/@cats/video/3",
  ]);
});

test("浏览器发现会先按正常跳转解析分享短链", async () => {
  const result = await discoverBrowserVideos({ ...youtubeSource, platform: "tiktok" }, {
    loadPage: async () => ({
      title: "TikTok search",
      antiAutomationDetected: false,
      links: [{ href: "https://vm.tiktok.com/short-cat", text: "Cute kittens", visible: true }],
    }),
    resolveUrl: async () => "https://www.tiktok.com/@cats/video/741234567891",
    capturePreview: async () => undefined,
  });

  assert.equal(result.items[0]?.sourceUrl, "https://www.tiktok.com/@cats/video/741234567891");
});

test("浏览器发现会使用视频卡片文本作为无文字链接的标题", async () => {
  const snapshot: DiscoveryPageSnapshot = {
    title: "小红书搜索",
    antiAutomationDetected: false,
    links: [{
      href: "https://www.xiaohongshu.com/explore/66aabbcc",
      text: "",
      cardText: "小猫第一次见到雪，反应太可爱了",
      visible: true,
    }],
  };
  const result = await discoverBrowserVideos({ ...youtubeSource, platform: "xiaohongshu" }, {
    loadPage: async () => snapshot,
  });

  assert.deepEqual(result.items, [{
    sourceUrl: "https://www.xiaohongshu.com/explore/66aabbcc",
    title: "小猫第一次见到雪，反应太可爱了",
    creatorName: "未知作者",
    discoveryMethod: "browser",
  }]);
});

test("TikTok 发现忽略排序文案并从链接补全作者账号", async () => {
  const result = await discoverBrowserVideos({ ...youtubeSource, platform: "tiktok" }, {
    loadPage: async () => ({
      title: "TikTok 搜索",
      antiAutomationDetected: false,
      links: [{
        href: "https://www.tiktok.com/@catgivry/video/7184354701629033770",
        text: "获赞最多",
        cardText: "小猫第一次看见雪，开心地在雪地里打滚。",
        visible: true,
      }],
    }),
    capturePreview: async () => undefined,
  });

  assert.deepEqual(result.items, [{
    sourceUrl: "https://www.tiktok.com/@catgivry/video/7184354701629033770",
    title: "小猫第一次看见雪，开心地在雪地里打滚。",
    creatorName: "@catgivry",
    creatorHandle: "@catgivry",
    discoveryMethod: "browser",
  }]);
});

test("TikTok 发现会采用懒加载候选中的封面地址", async () => {
  const result = await discoverBrowserVideos({ ...youtubeSource, platform: "tiktok" }, {
    loadPage: async () => ({
      title: "TikTok 搜索",
      antiAutomationDetected: false,
      links: [{
        href: "https://www.tiktok.com/@cats/video/741234567891",
        text: "Lazy loaded cat cover",
        thumbnailCandidateUrls: ["", "data:image/gif;base64,placeholder", "https://p16-sign-va.tiktokcdn.com/cat-cover.webp"],
        visible: true,
      }],
    }),
  });

  assert.equal(result.items[0]?.thumbnailUrl, "https://p16-sign-va.tiktokcdn.com/cat-cover.webp");
});

test("TikTok 没有封面时会使用视频画面截图作为预览", async () => {
  const result = await discoverBrowserVideos({ ...youtubeSource, platform: "tiktok" }, {
    loadPage: async () => ({
      title: "TikTok 搜索",
      antiAutomationDetected: false,
      links: [{
        href: "https://www.tiktok.com/@cats/video/741234567892",
        text: "Cat video",
        visible: true,
      }],
    }),
    capturePreview: async () => "/generated/animal/discovery-previews/tiktok-cat.jpg",
  } as unknown as browserDiscovery.BrowserDiscoveryDependencies);

  assert.equal(result.items[0]?.thumbnailUrl, "/generated/animal/discovery-previews/tiktok-cat.jpg");
});

test("浏览器页面没有可解析视频链接时要求人工处理而非记录成功零条", async () => {
  await assert.rejects(
    discoverBrowserVideos({ ...youtubeSource, platform: "tiktok" }, {
      loadPage: async () => ({
        title: "TikTok - Make Your Day",
        antiAutomationDetected: false,
        links: [],
      }),
    }),
    DiscoveryActionRequiredError,
  );
});

test("登录浏览器以可见最大化窗口启动", () => {
  const options = (browserDiscovery as typeof browserDiscovery & {
    discoveryLoginLaunchOptions?: (platform: "tiktok") => { args: string[]; windowsHide: boolean };
  }).discoveryLoginLaunchOptions?.("tiktok");

  assert.equal(options?.windowsHide, false);
  assert.ok(options?.args.includes("--start-maximized"));
});
