import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { runAnimalDiscoverySource } from "../lib/animal-video/discovery/worker";
import { createAnimalDiscoverySource, listAnimalCandidates, listAnimalFeedSessions, listAnimalVideoObservations } from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-feed-worker-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
after(() => { database.closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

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
