import assert from "node:assert/strict";
import test from "node:test";

import { parseAnimalDiscoverySourcePayload } from "../lib/animal-video/contracts";

test("TikTok 推荐流来源接受固定推荐流标识并拒绝其他平台", () => {
  assert.deepEqual(parseAnimalDiscoverySourcePayload({
    platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 20,
  }), {
    platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 20, minimumPopularity: 0, autoLikeCategories: [],
  });
  assert.throws(() => parseAnimalDiscoverySourcePayload({
    platform: "youtube", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 20,
  }), /推荐流/);
});

test("发现来源接受可配置的最低热度", () => {
  assert.equal(parseAnimalDiscoverySourcePayload({
    platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 20,
    minimumPopularity: 10_000,
  }).minimumPopularity, 10_000);
});
