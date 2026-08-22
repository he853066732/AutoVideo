import assert from "node:assert/strict";
import test from "node:test";

import { buildAnimalRenderPlan } from "../lib/animal-video/render-plan";
import type { AnimalEditProject } from "../lib/animal-video/types";

const project: AnimalEditProject = {
  id: "project-1",
  title: "小动物合集",
  status: "draft",
  createdAt: "2026-08-22T00:00:00.000Z",
  updatedAt: "2026-08-22T00:00:00.000Z",
  items: [
    {
      projectId: "project-1",
      candidateId: "candidate-1",
      sortOrder: 0,
      inSeconds: 1,
      outSeconds: 6,
      asset: {
        id: "asset-1",
        candidateId: "candidate-1",
        localPath: "data/animal-media/candidate-1/source.mp4",
        sha256: "a".repeat(64),
        durationSeconds: 10,
        width: 1080,
        height: 1920,
        hasAudio: true,
        fileSizeBytes: 10,
        createdAt: "2026-08-22T00:00:00.000Z",
      },
    },
    {
      projectId: "project-1",
      candidateId: "candidate-2",
      sortOrder: 1,
      inSeconds: 2,
      outSeconds: 9,
      asset: {
        id: "asset-2",
        candidateId: "candidate-2",
        localPath: "data/animal-media/candidate-2/source.mp4",
        sha256: "b".repeat(64),
        durationSeconds: 12,
        width: 1920,
        height: 1080,
        hasAudio: false,
        fileSizeBytes: 20,
        createdAt: "2026-08-22T00:00:00.000Z",
      },
    },
  ],
};

test("竖版计划使用模糊背景和原画等比居中且拼接全部片段", () => {
  const plan = buildAnimalRenderPlan(project, "portrait", "D:\\output\\portrait.mp4");

  assert.equal(plan.width, 1080);
  assert.equal(plan.height, 1920);
  assert.equal(plan.durationSeconds, 12);
  assert.deepEqual(plan.args.slice(0, 6), ["-y", "-ss", "1", "-t", "5", "-i"]);
  assert.match(plan.args[6]!, /candidate-1[\\/]source\.mp4$/);
  assert.deepEqual(plan.args.slice(7, 12), ["-ss", "2", "-t", "7", "-i"]);
  assert.match(plan.filterComplex, /split=2\[bg0\]\[fg0\]/);
  assert.match(plan.filterComplex, /scale=1080:1920:force_original_aspect_ratio=increase/);
  assert.match(plan.filterComplex, /crop=1080:1920,boxblur=20:2/);
  assert.match(plan.filterComplex, /scale=1080:1920:force_original_aspect_ratio=decrease/);
  assert.match(plan.filterComplex, /overlay=\(W-w\)\/2:\(H-h\)\/2/);
  assert.match(plan.filterComplex, /\[0:a\].*loudnorm=I=-16:TP=-1\.5:LRA=11/);
  assert.match(plan.filterComplex, /anullsrc=r=48000:cl=stereo,atrim=duration=7/);
  assert.match(plan.filterComplex, /concat=n=2:v=1:a=1\[outv\]\[outa\]/);
  assert.deepEqual(plan.args.slice(-7), [
    "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart",
    "D:\\output\\portrait.mp4",
  ]);
});

test("横版计划固定 1920×1080、H.264、AAC 和 30fps", () => {
  const plan = buildAnimalRenderPlan(project, "landscape", "D:\\output\\landscape.mp4");

  assert.equal(plan.width, 1920);
  assert.equal(plan.height, 1080);
  assert.match(plan.filterComplex, /scale=1920:1080:force_original_aspect_ratio=increase/);
  assert.equal(plan.args.includes("libx264"), true);
  assert.equal(plan.args.includes("yuv420p"), true);
  assert.equal(plan.args.includes("aac"), true);
  assert.equal(plan.args[plan.args.indexOf("-r") + 1], "30");
});

test("缺少本地素材的项目不会生成不完整命令", () => {
  const missingAsset = {
    ...project,
    items: [{ ...project.items[0]!, asset: undefined }],
  };
  assert.throws(
    () => buildAnimalRenderPlan(missingAsset, "portrait", "D:\\out.mp4"),
    /本地素材/,
  );
});
