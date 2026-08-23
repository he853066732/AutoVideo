import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import {
  createAnimalDiscoverySource,
  createAnimalFeedSession,
  createAnimalVisualRule,
  finishAnimalFeedSession,
  getAnimalFeedSession,
  listAnimalVideoObservations,
  recordAnimalVideoObservation,
} from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-feed-database-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

test("推荐流会话会保存多帧证据和视觉规则评分", () => {
  const source = createAnimalDiscoverySource({
    platform: "tiktok",
    kind: "recommendation",
    queryOrUrl: "for-you",
    intervalMinutes: 60,
    maxResults: 20,
  });
  const rule = createAnimalVisualRule({
    name: "真实猫咪互动",
    requiredLabels: ["真实猫", "互动"],
    excludedLabels: ["动画", "危险"],
    minimumScore: 0.8,
    minimumMatchingFrames: 2,
  });
  const session = createAnimalFeedSession(source.id);

  const observation = recordAnimalVideoObservation({
    sessionId: session.id,
    ruleId: rule.id,
    sourceUrl: "https://www.tiktok.com/@catlab/video/741234567890",
    title: "小猫和主人击掌",
    creatorName: "@catlab",
    creatorHandle: "@catlab",
    evidenceFrames: [
      { path: "/generated/animal/feed-evidence/a-0.jpg", seconds: 0.8 },
      { path: "/generated/animal/feed-evidence/a-1.jpg", seconds: 2.2 },
      { path: "/generated/animal/feed-evidence/a-2.jpg", seconds: 4.1 },
    ],
    score: 0.92,
    labels: ["真实猫", "互动"],
    status: "matched",
  });

  finishAnimalFeedSession(session.id, { status: "succeeded", viewedCount: 1, matchedCount: 1 });

  assert.equal(getAnimalFeedSession(session.id)?.status, "succeeded");
  assert.deepEqual(listAnimalVideoObservations(session.id)[0], observation);
  assert.equal(observation.evidenceFrames.length, 3);
  assert.deepEqual(observation.labels, ["真实猫", "互动"]);
});
