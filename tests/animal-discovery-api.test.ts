import assert from "node:assert/strict";
import test from "node:test";

import { parseAnimalDiscoverySourcePayload } from "../lib/animal-video/contracts";
import { POST as openDiscoveryLogin } from "../app/api/animal-discovery-login/route";

test("自动发现来源请求会验证平台、间隔和结果数量", () => {
  assert.deepEqual(parseAnimalDiscoverySourcePayload({
    platform: "youtube",
    kind: "keyword",
    queryOrUrl: " cute cats ",
    intervalMinutes: 60,
    maxResults: 10,
    minimumPopularity: 0,
  }), {
    platform: "youtube",
    kind: "keyword",
    queryOrUrl: "cute cats",
    intervalMinutes: 60,
    maxResults: 10,
    minimumPopularity: 0,
  });
  assert.throws(() => parseAnimalDiscoverySourcePayload({
    platform: "unknown", kind: "keyword", queryOrUrl: "cats", intervalMinutes: 60, maxResults: 10,
  }), /发现平台/);
  assert.throws(() => parseAnimalDiscoverySourcePayload({
    platform: "tiktok", kind: "keyword", queryOrUrl: "cats", intervalMinutes: 5, maxResults: 10,
  }), /扫描间隔/);
  assert.throws(() => parseAnimalDiscoverySourcePayload({
    platform: "tiktok", kind: "creator", queryOrUrl: "https://example.com/redirect", intervalMinutes: 60, maxResults: 10,
  }), /创作者页面/);
  assert.throws(() => parseAnimalDiscoverySourcePayload({
    platform: "tiktok", kind: "creator", queryOrUrl: "https://www.tiktok.com/@cats/video/123", intervalMinutes: 60, maxResults: 10,
  }), /创作者页面/);
});

test("登录浏览器接口拒绝不需要浏览器登录的平台", async () => {
  const response = await openDiscoveryLogin(new Request("http://localhost/api/animal-discovery-login", {
    method: "POST",
    body: JSON.stringify({ platform: "youtube" }),
  }));

  assert.equal(response.status, 400);
  assert.match((await response.json() as { error: string }).error, /登录浏览器/);
});
