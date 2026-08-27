import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { downloadAnimalCandidate } from "../lib/animal-video/download-worker";
import {
  getAnimalCandidate,
  importAnimalCandidate,
  recordAnimalAsset,
  reviewAnimalCandidate,
} from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-download-worker-"));
const assetRoot = path.join(process.cwd(), "data", "animal-media", `test-${path.basename(tempDir)}`);
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
mkdirSync(assetRoot, { recursive: true });

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
  rmSync(assetRoot, { recursive: true, force: true });
});

function importCandidate(id: string, approve = true) {
  const candidate = importAnimalCandidate({
    sourceUrl: `https://www.tiktok.com/@cat-home/video/${id}`,
    title: `候选 ${id}`,
    creatorName: "Animal Creator",
    rightsBasis: "owned",
    rightsNote: "本人拍摄",
  }).candidate;
  if (approve) reviewAnimalCandidate(candidate.id, "approve");
  return getAnimalCandidate(candidate.id)!;
}

function downloadedFile(candidateId: string) {
  const directory = path.join(assetRoot, candidateId);
  mkdirSync(directory, { recursive: true });
  const filePath = path.join(directory, "source.mp4");
  writeFileSync(filePath, Buffer.from(`video-${candidateId}`));
  return filePath;
}

const probeResult = {
  durationSeconds: 8,
  width: 1080,
  height: 1920,
  hasAudio: true,
  fileSizeBytes: 128,
};

test("已批准候选下载成功后记录素材并进入 downloaded", async () => {
  const candidate = importCandidate("worker-success");
  const filePath = downloadedFile(candidate.id);
  const result = await downloadAnimalCandidate(candidate.id, {
    download: async () => ({ filePath }),
    probe: async () => probeResult,
    hash: async () => "d".repeat(64),
    thumbnail: async () => "/generated/animal/thumbnails/worker-success.jpg",
  });

  assert.equal(result.status, "downloaded");
  assert.equal(result.asset?.sha256, "d".repeat(64));
  assert.equal(result.asset?.localPath.replaceAll("\\", "/").endsWith("/source.mp4"), true);
  assert.equal(result.thumbnailUrl, "/generated/animal/thumbnails/worker-success.jpg");
});

test("未审核候选不会调用下载器", async () => {
  const candidate = importCandidate("worker-pending", false);
  let called = false;
  await assert.rejects(
    downloadAnimalCandidate(candidate.id, {
      download: async () => {
        called = true;
        return { filePath: "never" };
      },
    }),
    /审核通过/,
  );
  assert.equal(called, false);
  assert.equal(getAnimalCandidate(candidate.id)?.status, "review_pending");
});

test("下载失败会保留错误并允许从 failed 状态重试", async () => {
  const candidate = importCandidate("worker-retry");
  await assert.rejects(
    downloadAnimalCandidate(candidate.id, {
      download: async () => {
        throw new Error("平台要求登录或验证码");
      },
    }),
    /登录或验证码/,
  );
  assert.equal(getAnimalCandidate(candidate.id)?.status, "failed");
  assert.match(getAnimalCandidate(candidate.id)?.lastError ?? "", /登录或验证码/);

  const filePath = downloadedFile(candidate.id);
  const retried = await downloadAnimalCandidate(candidate.id, {
    download: async () => ({ filePath }),
    probe: async () => probeResult,
    hash: async () => "e".repeat(64),
  });
  assert.equal(retried.status, "downloaded");
});

test("指纹重复时删除新文件并把候选标记为失败", async () => {
  const original = importCandidate("worker-original");
  recordAnimalAsset(original.id, {
    localPath: downloadedFile(original.id),
    sha256: "f".repeat(64),
    ...probeResult,
  });
  const duplicate = importCandidate("worker-duplicate");
  const duplicatePath = downloadedFile(duplicate.id);

  await assert.rejects(
    downloadAnimalCandidate(duplicate.id, {
      download: async () => ({ filePath: duplicatePath }),
      probe: async () => probeResult,
      hash: async () => "f".repeat(64),
    }),
    /重复/,
  );
  assert.equal(existsSync(duplicatePath), false);
  assert.equal(getAnimalCandidate(duplicate.id)?.status, "failed");
});
