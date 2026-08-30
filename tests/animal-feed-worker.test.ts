import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { discoverTikTokFeed, runAnimalDiscoverySource } from "../lib/animal-video/discovery/worker";
import { createAnimalDiscoverySource, getAnimalDiscoverySource, updateAnimalDiscoverySource, claimAnimalDiscoverySource, listAnimalCandidates, listAnimalFeedSessions, listAnimalVideoObservations } from "../lib/animal-video/repository";
import type { Page } from "playwright-core";
import { getBrowseLog, listBrowseLogs } from "../lib/animal-video/browse-log";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-feed-worker-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
after(() => { database.closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

test("逐条视觉识别后对命中视频点赞，过滤、未命中和重复视频不点赞", async () => {
  const input = { platform: "tiktok" as const, kind: "recommendation" as const, queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 5 };
  const source = createAnimalDiscoverySource({ ...input, autoLikeCategories: ["猫"] });
  const liked: string[] = [];
  const read: NonNullable<Parameters<typeof discoverTikTokFeed>[2]>["read"] = async (options) => {
    for (const title of ["猫", "自然", "过滤", "猫"]) {
      await options.onObservation?.({ sourceUrl: `https://www.tiktok.com/@test/video/${title === "猫" ? "741234567892" : title === "自然" ? "741234567893" : "741234567894"}`,
        title, creatorName: "test", evidenceFrames: [] }, {} as Page);
    }
    return { viewedCount: 4, items: [], skipped: {} };
  };
  const filter: Parameters<typeof discoverTikTokFeed>[1] = async (result) => ({ items: result.items.filter((item) => item.title !== "过滤").map((item) => ({ ...item, visualLabels: [`小类:${item.title}`] })) });
  const result = await discoverTikTokFeed(source, filter, { read, like: async (_page, url) => { liked.push(url); return "liked"; } });
  assert.deepEqual(liked, ["https://www.tiktok.com/@test/video/741234567892"]);
  assert.equal(result.items.length, 2);
  assert.equal(result.viewedCount, 4);
  const failed = await discoverTikTokFeed(source, filter, { read, like: async () => { throw new Error("需要登录"); } });
  assert.equal(failed.items.length, 2);
  assert.match(failed.warnings?.[0] ?? "", /需要登录/);
  const stopped = await discoverTikTokFeed(source, filter, {
    read: async (options) => { await read(options); throw new Error("推荐流没有切换"); },
    like: async () => "already-liked",
  });
  assert.equal(stopped.items.length, 2);
  assert.match(stopped.warnings?.[0] ?? "", /已识别素材仍保留/);
  const empty = await discoverTikTokFeed(source, filter, {
    read: async () => ({ viewedCount: 20, items: [], skipped: { "低于最低点赞数": 20 } }),
  });
  assert.match(empty.warnings?.[0] ?? "", /送模型识别 0 条/);
  assert.match(empty.warnings?.[0] ?? "", /低于最低点赞数 20 条/);
  const disabled = updateAnimalDiscoverySource(source.id, { ...input, autoLikeCategories: [], maxResults: 7 });
  assert.deepEqual(getAnimalDiscoverySource(source.id)?.autoLikeCategories, []);
  assert.equal(disabled.maxResults, 7);
  await discoverTikTokFeed(disabled, filter, { read, like: async () => { assert.fail("关闭后不应点赞"); } });
  claimAnimalDiscoverySource(source.id);
  assert.throws(() => updateAnimalDiscoverySource(source.id, input), /运行中不能/);
  database.getDatabase().prepare("UPDATE animal_discovery_sources SET status = 'ready' WHERE id = ?").run(source.id);
});

test("推荐流 worker 会保存命中视频的三帧观察记录", async () => {
  const source = createAnimalDiscoverySource({ platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 5 });
  await runAnimalDiscoverySource(source.id, {
    discover: async () => ({ items: [{
      sourceUrl: "https://www.tiktok.com/@catlab/video/741234567890", title: "小猫互动", creatorName: "@catlab", creatorHandle: "@catlab",
      thumbnailUrl: "/generated/animal/feed-evidence/a-0.jpg", discoveryMethod: "feed" as const,
      evidenceFrames: [
        { path: "/generated/animal/feed-evidence/a-0.jpg", seconds: 0.8 }, { path: "/generated/animal/feed-evidence/a-1.jpg", seconds: 1.7 }, { path: "/generated/animal/feed-evidence/a-2.jpg", seconds: 2.6 },
      ],
    }] }), feedVisionFilter: async (result) => result,
  });
  assert.equal(listAnimalFeedSessions(source.id)[0]?.matchedCount, 1);
  assert.equal(listAnimalVideoObservations()[0]?.evidenceFrames.length, 3);
});

test("推荐流 worker 不再按动物文本规则过滤安全分类素材", async () => {
  const source = createAnimalDiscoverySource({ platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 5 });
  await runAnimalDiscoverySource(source.id, {
    discover: async () => ({ items: [{
      sourceUrl: "https://www.tiktok.com/@swim/video/741234567891", title: "儿童游泳练习", creatorName: "@swim", creatorHandle: "@swim",
      discoveryMethod: "feed" as const, popularity: 23_000,
      evidenceFrames: [
        { path: "/generated/animal/feed-evidence/b-0.jpg", seconds: 0.8 }, { path: "/generated/animal/feed-evidence/b-1.jpg", seconds: 1.7 }, { path: "/generated/animal/feed-evidence/b-2.jpg", seconds: 2.6 },
      ],
    }] }),
    feedVisionFilter: async (result) => ({ ...result, items: result.items.map((item) => ({
      ...item, discoveryScore: 88, visualLabels: ["大类:人物", "小类:游泳"],
    })) }),
    now: () => new Date(Date.now() + 31_000),
  });
  const candidate = listAnimalCandidates().find((item) => item.title === "儿童游泳练习");
  assert.equal(candidate?.popularity, 23_000);
  assert.deepEqual(candidate?.visualLabels, ["大类:人物", "小类:游泳"]);
});

test("日志覆盖低热度、风险过滤、模型失败和点赞结果，并在模型返回前持久化", async () => {
  const source = createAnimalDiscoverySource({ platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 5, autoLikeCategories: ["猫"] });
  const ids: string[] = [];
  const read: NonNullable<Parameters<typeof discoverTikTokFeed>[2]>["read"] = async (options) => {
    for (const title of ["低热度", "猫", "风险", "失败"]) {
      const item = { sourceUrl: `https://www.tiktok.com/@test/video/${741234567800 + ids.length}`, title, creatorName: "test", evidenceFrames: [], liked: false };
      const id = await options.onVisit!({ ...item, status: title === "低热度" ? "skipped" : "observed", reason: title === "低热度" ? "低于最低点赞数" : undefined });
      ids.push(id);
      if (title !== "低热度") await options.onObservation!({ ...item, browseLogId: id }, {} as Page);
    }
    return { viewedCount: 4, items: [], skipped: {} };
  };
  await discoverTikTokFeed(source, async (input) => {
    const item = input.items[0];
    assert.equal(getBrowseLog(ids.at(-1)!)?.status, "observed");
    if (item.title === "失败") throw new Error("模型网络失败");
    const result = { usable: item.title === "猫", majorCategory: "animal_pet", minorCategory: "猫", tags: [], sceneTags: [], formatTags: ["真人实拍"], riskTags: item.title === "猫" ? [] : ["danger"], confidence: 0.9, reason: "测试判断理由", labels: ["猫"] };
    return { items: item.title === "猫" ? [{ ...item, visualLabels: ["猫"] }] : [], assessments: [{ sourceUrl: item.sourceUrl, provider: "codex", model: "gpt-5.6-luna", durationMs: 100, status: "classified", result }] };
  }, { read, like: async () => "already-liked", runId: "test-log-run" });
  assert.equal(getBrowseLog(ids[0])?.status, "skipped");
  assert.equal(getBrowseLog(ids[0])?.assessment, undefined);
  assert.equal(getBrowseLog(ids[1])?.likeAction, "already-liked");
  assert.equal(getBrowseLog(ids[1])?.liked, true);
  assert.equal(getBrowseLog(ids[2])?.status, "filtered");
  assert.equal(getBrowseLog(ids[2])?.assessment?.result?.reason, "测试判断理由");
  assert.equal(getBrowseLog(ids[3])?.status, "failed");
  assert.match(getBrowseLog(ids[3])?.assessment?.error ?? "", /模型网络失败/);
  assert.ok(listBrowseLogs().total >= 4);
});
