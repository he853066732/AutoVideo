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
  queueAnimalEmailDelivery,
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
    sourceUrl: `https://www.youtube.com/watch?v=${id}`,
    title: `动物素材 ${id}`,
    creatorName: "Cat Home",
    creatorHandle: "@cat-home",
    rightsBasis: "authorized" as const,
    rightsNote: "作者邮件授权",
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

test("权利依据未知的素材不能审核通过", () => {
  const candidate = importAnimalCandidate({
    sourceUrl: "https://www.tiktok.com/@kitten/video/741234567890",
    title: "小猫打哈欠",
    creatorName: "未知作者",
    rightsBasis: "unknown",
    rightsNote: "",
  }).candidate;

  assert.throws(() => reviewAnimalCandidate(candidate.id, "approve"), /权利依据/);
  assert.equal(getAnimalCandidate(candidate.id)?.status, "review_pending");
  assert.equal(reviewAnimalCandidate(candidate.id, "reject").status, "rejected");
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

test("剪辑项目校验素材状态、片段边界、总时长和片段数量", () => {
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
  assert.throws(
    () => createAnimalEditProject({
      title: "过长",
      items: [
        { candidateId: one.id, inSeconds: 0, outSeconds: 31 },
        { candidateId: two.id, inSeconds: 0, outSeconds: 31 },
      ],
    }),
    /60 秒/,
  );
  assert.throws(
    () => createAnimalEditProject({ title: "没有素材", items: [] }),
    /一到五段/,
  );
});

test("同一已渲染项目只能创建一个邮件任务", () => {
  const project = getAnimalDashboardSnapshot().projects[0]!;
  database.getDatabase().prepare(
    "UPDATE animal_edit_projects SET status = 'rendered' WHERE id = ?",
  ).run(project.id);

  assert.equal(queueAnimalEmailDelivery(project.id, "853066732@qq.com"), true);
  assert.equal(queueAnimalEmailDelivery(project.id, "853066732@qq.com"), false);
  const snapshot = getAnimalDashboardSnapshot();
  assert.equal(snapshot.emailDeliveries.length, 1);
  assert.equal(snapshot.projects[0]?.status, "email_queued");
});
