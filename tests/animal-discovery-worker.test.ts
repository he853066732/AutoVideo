import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { DiscoveryActionRequiredError } from "../lib/animal-video/discovery";
import { runAnimalDiscoverySource, runNextAnimalDiscovery } from "../lib/animal-video/discovery/worker";
import {
  createAnimalDiscoverySource,
  getAnimalCandidate,
  getAnimalDiscoverySource,
  listAnimalDiscoveryRuns,
} from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-discovery-worker-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

test("发现 worker 会导入候选并记录完成任务", async () => {
  const source = createAnimalDiscoverySource({
    platform: "youtube", kind: "keyword", queryOrUrl: "cats", intervalMinutes: 60, maxResults: 5,
  });
  const run = await runAnimalDiscoverySource(source.id, {
    discover: async () => ({
      items: [{
        sourceUrl: "https://www.youtube.com/watch?v=worker-cat",
        title: "Worker cat",
        creatorName: "Cat Home",
        discoveryMethod: "youtube_api" as const,
      }],
    }),
    visionFilter: async (result) => result,
  });

  assert.equal(run.status, "succeeded");
  assert.equal(run.insertedCount, 1);
  assert.equal(getAnimalCandidate(run.candidateIds[0]!)?.status, "discovered_pending");
  assert.equal(listAnimalDiscoveryRuns()[0]?.status, "succeeded");
});

test("需要人工登录时 worker 暂停来源而不重试", async () => {
  const source = createAnimalDiscoverySource({
    platform: "tiktok", kind: "keyword", queryOrUrl: "cats", intervalMinutes: 60, maxResults: 5,
  });
  const run = await runAnimalDiscoverySource(source.id, {
    discover: async () => { throw new DiscoveryActionRequiredError("需要登录"); },
  });

  assert.equal(run.status, "paused");
  assert.match(getAnimalDiscoverySource(source.id)?.lastError ?? "", /需要登录/);
  assert.ok(Date.parse(getAnimalDiscoverySource(source.id)!.nextRunAt) > Date.now() + 23 * 60 * 60 * 1000);
});

test("平台限流 429 会进入二十四小时人工处理暂停", async () => {
  const source = createAnimalDiscoverySource({
    platform: "douyin", kind: "keyword", queryOrUrl: "rate limited cats", intervalMinutes: 60, maxResults: 5,
  });
  const now = new Date("2026-08-22T00:00:00.000Z");
  const run = await runAnimalDiscoverySource(source.id, {
    now: () => now,
    discover: async () => { throw new Error("YouTube 搜索失败：429"); },
  });

  assert.equal(run.status, "paused");
  assert.equal(getAnimalDiscoverySource(source.id)?.nextRunAt, "2026-08-23T00:00:00.000Z");
});

test("定时 worker 通过同一原子领取流程执行到期来源", async () => {
  const source = createAnimalDiscoverySource({
    platform: "douyin", kind: "keyword", queryOrUrl: "cats", intervalMinutes: 60, maxResults: 5,
  });
  const run = await runNextAnimalDiscovery({
    discover: async () => ({ items: [] }),
  });

  assert.equal(run?.sourceId, source.id);
  assert.equal(run?.status, "succeeded");
  assert.equal(getAnimalDiscoverySource(source.id)?.status, "ready");
});

test("临时失败使用指数退避，并在第三次失败后暂停来源", async () => {
  const source = createAnimalDiscoverySource({
    platform: "xiaohongshu", kind: "keyword", queryOrUrl: "cats", intervalMinutes: 60, maxResults: 5,
  });
  const firstNow = new Date("2026-08-22T00:00:00.000Z");
  await runAnimalDiscoverySource(source.id, {
    now: () => firstNow,
    discover: async () => { throw new Error("temporary network error"); },
  });
  assert.equal(getAnimalDiscoverySource(source.id)?.failureCount, 1);
  assert.equal(getAnimalDiscoverySource(source.id)?.nextRunAt, "2026-08-22T00:15:00.000Z");

  const secondNow = new Date("2026-08-22T01:00:00.000Z");
  await runAnimalDiscoverySource(source.id, {
    now: () => secondNow,
    discover: async () => { throw new Error("temporary network error"); },
  });
  assert.equal(getAnimalDiscoverySource(source.id)?.failureCount, 2);
  assert.equal(getAnimalDiscoverySource(source.id)?.nextRunAt, "2026-08-22T01:30:00.000Z");

  await runAnimalDiscoverySource(source.id, {
    now: () => new Date("2026-08-22T02:00:00.000Z"),
    discover: async () => { throw new Error("temporary network error"); },
  });
  assert.equal(getAnimalDiscoverySource(source.id)?.status, "paused");
});

test("同一平台不会并发运行两个发现来源", async () => {
  const firstSource = createAnimalDiscoverySource({
    platform: "xiaohongshu", kind: "keyword", queryOrUrl: "cats a", intervalMinutes: 60, maxResults: 5,
  });
  const secondSource = createAnimalDiscoverySource({
    platform: "xiaohongshu", kind: "keyword", queryOrUrl: "cats b", intervalMinutes: 60, maxResults: 5,
  });
  let releaseFirstRun: (() => void) | undefined;
  const firstRun = runAnimalDiscoverySource(firstSource.id, {
    now: () => new Date("2031-01-01T00:00:00.000Z"),
    discover: async () => new Promise((resolve) => {
      releaseFirstRun = () => resolve({ items: [] });
    }),
  });
  await new Promise((resolve) => setImmediate(resolve));

  await assert.rejects(
    () => runAnimalDiscoverySource(secondSource.id, {
      now: () => new Date("2031-01-01T00:00:00.000Z"), discover: async () => ({ items: [] }),
    }),
    /已有自动发现任务正在运行/,
  );
  releaseFirstRun?.();
  await firstRun;
});

test("同平台完成后等待三十秒才允许下一个页面发现", async () => {
  const firstSource = createAnimalDiscoverySource({
    platform: "tiktok", kind: "keyword", queryOrUrl: "cats c", intervalMinutes: 60, maxResults: 5,
  });
  const secondSource = createAnimalDiscoverySource({
    platform: "tiktok", kind: "keyword", queryOrUrl: "cats d", intervalMinutes: 60, maxResults: 5,
  });
  await runAnimalDiscoverySource(firstSource.id, {
    now: () => new Date("2030-01-01T00:00:00.000Z"),
    discover: async () => ({ items: [] }),
  });

  await assert.rejects(
    () => runAnimalDiscoverySource(secondSource.id, {
      now: () => new Date("2030-01-01T00:00:15.000Z"), discover: async () => ({ items: [] }),
    }),
    /平台.*等待/,
  );
  const run = await runAnimalDiscoverySource(secondSource.id, {
    now: () => new Date("2030-01-01T00:00:31.000Z"), discover: async () => ({ items: [] }),
  });
  assert.equal(run.status, "succeeded");
});
