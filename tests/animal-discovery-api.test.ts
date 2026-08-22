import assert from "node:assert/strict";
import test from "node:test";

import { parseAnimalDiscoverySourcePayload } from "../lib/animal-video/contracts";

test("自动发现来源请求会验证平台、间隔和结果数量", () => {
  assert.deepEqual(parseAnimalDiscoverySourcePayload({
    platform: "youtube",
    kind: "keyword",
    queryOrUrl: " cute cats ",
    intervalMinutes: 60,
    maxResults: 10,
  }), {
    platform: "youtube",
    kind: "keyword",
    queryOrUrl: "cute cats",
    intervalMinutes: 60,
    maxResults: 10,
  });
  assert.throws(() => parseAnimalDiscoverySourcePayload({
    platform: "unknown", kind: "keyword", queryOrUrl: "cats", intervalMinutes: 60, maxResults: 10,
  }), /发现平台/);
  assert.throws(() => parseAnimalDiscoverySourcePayload({
    platform: "tiktok", kind: "keyword", queryOrUrl: "cats", intervalMinutes: 5, maxResults: 10,
  }), /扫描间隔/);
});
