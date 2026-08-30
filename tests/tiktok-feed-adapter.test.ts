import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceTikTokFeed,
  buildTikTokFeedVideoUrl,
  collectTikTokFeedObservations,
  findTikTokVideoUrl,
} from "../lib/animal-video/discovery/tiktok-feed";

test("推荐流采集会保留三帧证据并按视频链接去重", async () => {
  const result = await collectTikTokFeedObservations({ maxVideos: 3 }, {
    next: async (index) => index < 3 ? {
      sourceUrl: index === 2
        ? "https://www.tiktok.com/@catlab/video/741234567890"
        : `https://www.tiktok.com/@catlab/video/74123456789${index}`,
      title: "小猫互动",
      creatorName: "@catlab",
      creatorHandle: "@catlab",
      frames: [
        { path: `/generated/animal/feed-evidence/${index}-0.jpg`, seconds: 0.8 },
        { path: `/generated/animal/feed-evidence/${index}-1.jpg`, seconds: 2.1 },
        { path: `/generated/animal/feed-evidence/${index}-2.jpg`, seconds: 3.4 },
      ],
    } : undefined,
  });

  assert.equal(result.viewedCount, 3);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0]?.evidenceFrames.length, 3);
  assert.equal(result.items[0]?.sourceUrl, "https://www.tiktok.com/@catlab/video/741234567890");
});

test("当前视频没有可解析链接时会跳过并继续读取下一条", async () => {
  const result = await collectTikTokFeedObservations({ maxVideos: 2 }, {
    next: async (index) => index === 0 ? { status: "skip" } : {
      sourceUrl: "https://www.tiktok.com/@catlab/video/741234567899",
      title: "下一条小猫", creatorName: "@catlab",
      frames: [
        { path: "/generated/animal/feed-evidence/b-0.jpg", seconds: 0.8 },
        { path: "/generated/animal/feed-evidence/b-1.jpg", seconds: 1.7 },
        { path: "/generated/animal/feed-evidence/b-2.jpg", seconds: 2.6 },
      ],
    },
  });

  assert.equal(result.viewedCount, 2);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]?.title, "下一条小猫");
});

test("推荐流在截图前按来源配置的最低热度跳过低热度视频", async () => {
  const result = await collectTikTokFeedObservations({ maxVideos: 2, minimumPopularity: 10_000 }, {
    next: async (index) => ({
      sourceUrl: `https://www.tiktok.com/@catlab/video/7412345678${index}0`,
      title: index === 0 ? "低热度" : "高热度", creatorName: "@catlab", popularity: index === 0 ? 900 : 12_000,
      frames: [
        { path: `/generated/animal/feed-evidence/heat-${index}-0.jpg`, seconds: 0.8 },
        { path: `/generated/animal/feed-evidence/heat-${index}-1.jpg`, seconds: 1.7 },
        { path: `/generated/animal/feed-evidence/heat-${index}-2.jpg`, seconds: 2.6 },
      ],
    }),
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]?.title, "高热度");
  assert.equal(result.items[0]?.popularity, 12_000);
  assert.deepEqual(result.skipped, { "低于最低点赞数": 1 });
});

test("未读取到点赞数时不能当作零热度刷走", async () => {
  await assert.rejects(collectTikTokFeedObservations({ maxVideos: 2, minimumPopularity: 1000 }, {
    next: async () => ({ sourceUrl: "https://www.tiktok.com/@test/video/741234567890", title: "尚未加载", creatorName: "test", frames: [] }),
  }), /未读取到点赞数/);
});

test("视频身份没有变化时只滚动一次并报告失败", async () => {
  let wheels = 0;
  assert.equal(await advanceTikTokFeed({ identity: async () => "same", wheel: async () => { wheels++; }, wait: async () => undefined }), false);
  assert.equal(wheels, 1);
});

test("推进推荐流使用滚轮并等待视频身份变化", async () => {
  let identity = "video-a";
  let wheels = 0;
  const moved = await advanceTikTokFeed({
    identity: async () => identity,
    wheel: async () => { wheels += 1; identity = "video-b"; },
    wait: async () => undefined,
  });
  assert.equal(moved, true);
  assert.equal(wheels, 1);
});

test("推荐流从当前卡片和分享链接候选中提取稳定视频地址", () => {
  const url = findTikTokVideoUrl([
    "https://www.tiktok.com/foryou",
    "/@catlab/video/741234567890?is_from_webapp=1",
    "https://www.tiktok.com/@catlab/video/741234567890?sender_device=pc",
  ]);

  assert.equal(url, "https://www.tiktok.com/@catlab/video/741234567890");
});

test("推荐流不会把创作者页或 For You 地址误当作视频", () => {
  assert.equal(findTikTokVideoUrl([
    "https://www.tiktok.com/foryou",
    "https://www.tiktok.com/@catlab",
    "javascript:void(0)",
  ]), undefined);
});

test("推荐流从播放器容器 ID 和卡片作者链接构造视频地址", () => {
  const url = buildTikTokFeedVideoUrl({
    playerId: "xgwrapper-0-7660480097337625864",
    authorHref: "https://www.tiktok.com/@giaidieusaotruc",
  });

  assert.equal(url, "https://www.tiktok.com/@giaidieusaotruc/video/7660480097337625864");
});
