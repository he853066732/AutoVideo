import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { DiscoveryActionRequiredError } from "../lib/animal-video/discovery";
import { runAnimalDiscoverySource } from "../lib/animal-video/discovery/worker";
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
