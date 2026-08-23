import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import {
  createAnimalDiscoverySource,
  getAnimalCandidate,
  importDiscoveredAnimalCandidates,
  reviewAnimalCandidate,
  updateAnimalCandidateRights,
} from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-discovery-database-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

test("自动发现候选补充授权说明后可以审核通过", () => {
  const source = createAnimalDiscoverySource({
    platform: "youtube", kind: "keyword", queryOrUrl: "cute dogs", intervalMinutes: 60, maxResults: 10,
  });
  const imported = importDiscoveredAnimalCandidates(source.id, [{
    sourceUrl: "https://youtu.be/discovery-dog",
    title: "Cute dog",
    creatorName: "Dog Home",
  }]);
  const candidateId = imported.candidateIds[0]!;

  updateAnimalCandidateRights(candidateId, {
    rightsBasis: "authorized",
    rightsNote: "作者邮件授权，2026-08-22",
  });

  assert.equal(reviewAnimalCandidate(candidateId, "approve").status, "approved");
});

test("重复发现同一视频只创建一个待审核候选", () => {
  const source = createAnimalDiscoverySource({
    platform: "youtube",
    kind: "keyword",
    queryOrUrl: "cute cats",
    intervalMinutes: 60,
    maxResults: 20,
  });
  const item = {
    sourceUrl: "https://youtu.be/discovery-cat",
    title: "Cute cat",
    creatorName: "Cat Home",
    discoveredAt: "2026-08-22T00:00:00.000Z",
  };

  const first = importDiscoveredAnimalCandidates(source.id, [item]);
  const second = importDiscoveredAnimalCandidates(source.id, [{
    ...item,
    title: "Changed title",
    creatorName: "Different creator",
    thumbnailUrl: "/generated/animal/discovery-previews/updated-cat.jpg",
    discoveredAt: "2026-08-22T01:00:00.000Z",
  }]);

  assert.equal(first.inserted, 1);
  assert.equal(second.duplicates, 1);
  const candidate = getAnimalCandidate(first.candidateIds[0]!);
  assert.equal(candidate?.status, "discovered_pending");
  assert.equal(candidate?.rightsBasis, "unknown");
  assert.equal(candidate?.title, "Changed title");
  assert.equal(candidate?.creatorName, "Different creator");
  assert.equal(candidate?.thumbnailUrl, "/generated/animal/discovery-previews/updated-cat.jpg");
});

test("安全推荐流素材会保存热度和视觉分类标签", () => {
  const source = createAnimalDiscoverySource({
    platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 10,
  });
  const imported = importDiscoveredAnimalCandidates(source.id, [{
    sourceUrl: "https://www.tiktok.com/@pool/video/741234567892",
    title: "儿童游泳", creatorName: "@pool", discoveryMethod: "feed",
    discoveryScore: 90, popularity: 115400,
    visualLabels: ["大类:人物", "小类:children", "pool"],
  }]);

  const candidate = getAnimalCandidate(imported.candidateIds[0]!);
  assert.equal(candidate?.popularity, 115400);
  assert.deepEqual(candidate?.visualLabels, ["大类:人物", "小类:children", "pool"]);
});
