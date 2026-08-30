import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import {
  createAnimalEditProject,
  getAnimalCandidate,
  getAnimalDashboardSnapshot,
  importAnimalCandidate,
  recordAnimalAsset,
  reviewAnimalCandidate,
} from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-video-database-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

function authorizedInput(id: string) {
  return {
    sourceUrl: `https://www.tiktok.com/@cat-home/video/${id}`,
    title: `动物素材 ${id}`,
    creatorName: "Cat Home",
    creatorHandle: "@cat-home",
    rightsBasis: "authorized" as const,
    rightsNote: "作者邮件授权",
    majorCategory: "animal_pet",
    minorCategory: "猫",
  };
}

function approveWithAsset(id: string, sha256: string, durationSeconds = 10) {
  const imported = importAnimalCandidate(authorizedInput(id)).candidate;
  reviewAnimalCandidate(imported.id, "approve");
  recordAnimalAsset(imported.id, {
    localPath: `data/animal-media/${imported.id}/source.mp4`,
    sha256,
    durationSeconds,
    width: 1080,
    height: 1920,
    hasAudio: true,
    fileSizeBytes: 1024,
  });
  return getAnimalCandidate(imported.id)!;
}

test("同一来源链接重复导入会返回同一候选而不重复写入", () => {
  const input = authorizedInput("same-source");
  const first = importAnimalCandidate(input);
  const again = importAnimalCandidate(input);

  assert.equal(first.inserted, true);
  assert.equal(again.inserted, false);
  assert.equal(again.candidate.id, first.candidate.id);
  assert.equal(getAnimalDashboardSnapshot().candidates.length, 1);
});

test("内部镜像站素材无需权利说明即可审核通过", () => {
  const candidate = importAnimalCandidate({
    sourceUrl: "https://www.tiktok.com/@kitten/video/741234567890",
    title: "小猫打哈欠",
    creatorName: "未知作者",
    rightsBasis: "unknown",
    rightsNote: "",
  }).candidate;

  assert.equal(reviewAnimalCandidate(candidate.id, "approve").status, "approved");
});

test("下载素材会保存媒体信息并拒绝相同文件指纹", () => {
  const first = approveWithAsset("asset-one", "a".repeat(64));
  assert.equal(first.status, "downloaded");
  assert.equal(first.asset?.durationSeconds, 10);
  assert.equal(first.asset?.hasAudio, true);

  const second = importAnimalCandidate(authorizedInput("asset-two")).candidate;
  reviewAnimalCandidate(second.id, "approve");
  assert.throws(
    () => recordAnimalAsset(second.id, {
      localPath: `data/animal-media/${second.id}/source.mp4`,
      sha256: "a".repeat(64),
      durationSeconds: 8,
      width: 1920,
      height: 1080,
      hasAudio: false,
      fileSizeBytes: 2048,
    }),
    /重复/,
  );
  assert.equal(getAnimalCandidate(second.id)?.asset, undefined);
});

test("剪辑项目校验素材状态、片段边界和片段数量", () => {
  const one = approveWithAsset("project-one", "b".repeat(64), 40);
  const two = approveWithAsset("project-two", "c".repeat(64), 40);
  const project = createAnimalEditProject({
    title: "今天也被小动物治愈",
    items: [
      { candidateId: one.id, inSeconds: 1, outSeconds: 7 },
      { candidateId: two.id, inSeconds: 2, outSeconds: 8 },
    ],
  });

  assert.equal(project.status, "draft");
  assert.deepEqual(
    project.items.map((item) => [item.sortOrder, item.inSeconds, item.outSeconds]),
    [[0, 1, 7], [1, 2, 8]],
  );
  assert.throws(
    () => createAnimalEditProject({
      title: "越界",
      items: [{ candidateId: one.id, inSeconds: 39, outSeconds: 41 }],
    }),
    /素材时长/,
  );
  const fullLength = createAnimalEditProject({
    title: "完整素材",
    items: [
      { candidateId: one.id, inSeconds: 0, outSeconds: 40 },
      { candidateId: two.id, inSeconds: 0, outSeconds: 40 },
    ],
  });
  assert.equal(fullLength.items.reduce((sum, item) => sum + item.outSeconds - item.inSeconds, 0), 80);
  const dog = importAnimalCandidate({ ...authorizedInput("project-dog"), majorCategory: "animal_pet", minorCategory: "狗" }).candidate;
  reviewAnimalCandidate(dog.id, "approve");
  recordAnimalAsset(dog.id, { localPath: `data/animal-media/${dog.id}/source.mp4`, sha256: "d".repeat(64),
    durationSeconds: 10, width: 1080, height: 1920, hasAudio: true, fileSizeBytes: 100 });
  assert.throws(() => createAnimalEditProject({ title: "禁止猫狗混剪", items: [
    { candidateId: one.id, inSeconds: 0, outSeconds: 5 }, { candidateId: dog.id, inSeconds: 0, outSeconds: 5 },
  ] }), /同一类型/);
  assert.throws(
    () => createAnimalEditProject({ title: "没有素材", items: [] }),
    /一到五段/,
  );
});
