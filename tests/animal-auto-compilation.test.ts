import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import {
  createAnimalAutoCompilation,
  runAnimalAutoCompilation,
} from "../lib/animal-video/auto-compilation";
import {
  getAnimalCandidate,
  importAnimalCandidate,
  recordAnimalAsset,
  reviewAnimalCandidate,
} from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-auto-compilation-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");

after(() => { database.closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

test("自动合辑只选择已下载的素材并遵守目标数量", () => {
  const ids = [0, 1, 2].map((index) => {
    const result = importAnimalCandidate({
      sourceUrl: `https://www.tiktok.com/@catlab/video/74123456789${index}`,
      title: `猫咪 ${index}`,
      creatorName: "@catlab",
      rightsBasis: "authorized",
      rightsNote: "实验室授权",
      majorCategory: "animal_pet", minorCategory: "猫",
    });
    reviewAnimalCandidate(result.candidate.id, "approve");
    recordAnimalAsset(result.candidate.id, {
      localPath: `data/animal-media/${result.candidate.id}/source.mp4`,
      sha256: `${index + 1}`.repeat(64), durationSeconds: 10, width: 1080, height: 1920, hasAudio: true, fileSizeBytes: 100,
    });
    return result.candidate.id;
  });

  const project = createAnimalAutoCompilation({ title: "今日猫咪", targetCount: 3 });
  assert.equal(project?.items.length, 3);
  assert.deepEqual(project?.items.map((item) => item.candidateId).sort(), ids.sort());
  assert.deepEqual(project?.items.map((item) => [item.inSeconds, item.outSeconds]), [[0, 10], [0, 10], [0, 10]]);
});

test("全自动合辑会下载视觉命中素材并渲染成片", async () => {
  const candidates = [0, 1].map((index) => importAnimalCandidate({
    sourceUrl: `https://www.tiktok.com/@autocut/video/75123456789${index}`,
    title: `自动素材 ${index}`,
    creatorName: "@autocut",
    rightsBasis: "unknown",
    rightsNote: "",
    majorCategory: "animal_pet", minorCategory: "猫",
  }).candidate);
  const downloadedIds: string[] = [];
  let renderedProjectId = "";
  const rendered = await runAnimalAutoCompilation({
    title: "自动闭环",
    targetCount: 2,
  }, {
    download: async (candidateId) => {
      downloadedIds.push(candidateId);
      recordAnimalAsset(candidateId, {
        localPath: `data/animal-media/${candidateId}/source.mp4`,
        sha256: candidateId.replaceAll("-", "").padEnd(64, "0").slice(0, 64),
        durationSeconds: 10,
        width: 1080,
        height: 1920,
        hasAudio: true,
        fileSizeBytes: 100,
      });
      return getAnimalCandidate(candidateId)!;
    },
    render: async (projectId) => {
      renderedProjectId = projectId;
      return {
        id: projectId,
        title: "自动闭环",
        status: "rendered",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        items: [],
      };
    },
  });
  assert.equal(downloadedIds.length, 2);
  assert.deepEqual(downloadedIds.sort(), candidates.map((item) => item.id).sort());
  assert.ok(renderedProjectId);
  assert.equal(rendered.status, "rendered");
});
