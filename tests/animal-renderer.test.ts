import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { renderAnimalProject } from "../lib/animal-video/renderer";
import {
  createAnimalEditProject,
  getAnimalEditProject,
  importAnimalCandidate,
  recordAnimalAsset,
  reviewAnimalCandidate,
} from "../lib/animal-video/repository";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-renderer-"));
const assetRoot = path.join(process.cwd(), "data", "animal-media", `render-${path.basename(tempDir)}`);
const generatedDirectories: string[] = [];
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
mkdirSync(assetRoot, { recursive: true });

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
  rmSync(assetRoot, { recursive: true, force: true });
  for (const directory of generatedDirectories) rmSync(directory, { recursive: true, force: true });
});

function createDownloadedCandidate(externalId: string, sha: string) {
  const candidate = importAnimalCandidate({
    sourceUrl: `https://www.tiktok.com/@animal-home/video/${externalId}`,
    title: `可爱素材 ${externalId}`,
    creatorName: "小动物之家",
    creatorHandle: "@animal-home",
    rightsBasis: "authorized",
    rightsNote: "作者书面授权用于二次剪辑",
    majorCategory: "animal_pet", minorCategory: "猫",
  }).candidate;
  reviewAnimalCandidate(candidate.id, "approve");
  const directory = path.join(assetRoot, candidate.id);
  mkdirSync(directory, { recursive: true });
  const filePath = path.join(directory, "source.mp4");
  writeFileSync(filePath, Buffer.from(`source-${externalId}`));
  recordAnimalAsset(candidate.id, {
    localPath: filePath,
    sha256: sha.repeat(64),
    durationSeconds: 10,
    width: 1080,
    height: 1920,
    hasAudio: true,
    fileSizeBytes: 128,
  });
  return { candidateId: candidate.id, filePath };
}

function publicFile(publicPath: string | undefined) {
  assert.ok(publicPath);
  return path.join(process.cwd(), "public", publicPath.replace(/^[/\\]+/, ""));
}

test("渲染项目会生成横竖视频、首帧和 UTF-8 来源清单", async () => {
  const first = createDownloadedCandidate("render-one", "1");
  const second = createDownloadedCandidate("render-two", "2");
  const project = createAnimalEditProject({
    title: "今日份小动物治愈合集",
    items: [
      { candidateId: first.candidateId, inSeconds: 0, outSeconds: 5 },
      { candidateId: second.candidateId, inSeconds: 1, outSeconds: 6 },
    ],
  });
  generatedDirectories.push(path.join(process.cwd(), "public", "generated", "animal", project.id));

  const rendered = await renderAnimalProject(project.id, {
    execute: async (_command, args) => {
      const outputPath = args.at(-1)!;
      mkdirSync(path.dirname(outputPath), { recursive: true });
      writeFileSync(outputPath, Buffer.from("fake-ffmpeg-output"));
      return { stdout: "", stderr: "" };
    },
  });

  assert.equal(rendered.status, "rendered");
  assert.equal(existsSync(publicFile(rendered.landscapeVideoPath)), true);
  assert.equal(existsSync(publicFile(rendered.portraitVideoPath)), true);
  assert.equal(existsSync(publicFile(rendered.landscapeCoverPath)), true);
  assert.equal(existsSync(publicFile(rendered.portraitCoverPath)), true);
  const manifestPath = publicFile(rendered.sourceManifestPath);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    projectTitle: string;
    sources: Array<{ creatorName: string; rightsBasis: string; sourceUrl: string }>;
  };
  assert.equal(manifest.projectTitle, "今日份小动物治愈合集");
  assert.equal(manifest.sources.length, 2);
  assert.deepEqual(manifest.sources[0], {
    creatorName: "小动物之家",
    creatorHandle: "@animal-home",
    rightsBasis: "authorized",
    rightsNote: "作者书面授权用于二次剪辑",
    sourcePlatform: "tiktok",
    sourceUrl: "https://www.tiktok.com/@animal-home/video/render-one",
    title: "可爱素材 render-one",
  });
});

test("FFmpeg 失败会保留源素材和项目参数以便重试", async () => {
  const source = createDownloadedCandidate("render-failure", "3");
  const project = createAnimalEditProject({
    title: "失败后重试",
    items: [{ candidateId: source.candidateId, inSeconds: 0, outSeconds: 4 }],
  });
  generatedDirectories.push(path.join(process.cwd(), "public", "generated", "animal", project.id));

  await assert.rejects(
    renderAnimalProject(project.id, {
      execute: async () => {
        throw new Error("ffmpeg 编码器不可用");
      },
    }),
    /编码器不可用/,
  );
  assert.equal(getAnimalEditProject(project.id)?.status, "failed");
  assert.match(getAnimalEditProject(project.id)?.lastError ?? "", /编码器不可用/);
  assert.equal(existsSync(source.filePath), true);
  assert.equal(getAnimalEditProject(project.id)?.items[0]?.inSeconds, 0);
  assert.equal(getAnimalEditProject(project.id)?.items[0]?.outSeconds, 4);
});
