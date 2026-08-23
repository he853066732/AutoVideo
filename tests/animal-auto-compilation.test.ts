import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { createAnimalAutoCompilation } from "../lib/animal-video/auto-compilation";
import { importAnimalCandidate, recordAnimalAsset, reviewAnimalCandidate } from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-auto-compilation-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");

after(() => { database.closeDatabase(); rmSync(tempDir, { recursive: true, force: true }); });

test("自动合辑只选择已授权且已下载的素材并遵守目标数量", () => {
  const ids = [0, 1, 2].map((index) => {
    const result = importAnimalCandidate({
      sourceUrl: `https://www.tiktok.com/@catlab/video/74123456789${index}`,
      title: `猫咪 ${index}`,
      creatorName: "@catlab",
      rightsBasis: "authorized",
      rightsNote: "实验室授权",
    });
    reviewAnimalCandidate(result.candidate.id, "approve");
    recordAnimalAsset(result.candidate.id, {
      localPath: `data/animal-media/${result.candidate.id}/source.mp4`,
      sha256: `${index + 1}`.repeat(64), durationSeconds: 10, width: 1080, height: 1920, hasAudio: true, fileSizeBytes: 100,
    });
    return result.candidate.id;
  });

  const project = createAnimalAutoCompilation({ title: "今日猫咪", targetCount: 3, clipDurationSeconds: 4 });
  assert.equal(project?.items.length, 3);
  assert.deepEqual(project?.items.map((item) => item.candidateId).sort(), ids.sort());
});
