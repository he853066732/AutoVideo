import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  classifyAnimalPreviewImages,
  filterAnimalVideosByVision,
} from "../lib/animal-video/vision-filter";

test("本地视觉识别只保留真实猫概率更高且达到门槛的候选", async () => {
  const result = await filterAnimalVideosByVision({
    items: [
      {
        sourceUrl: "https://www.tiktok.com/@real/video/741234567890",
        title: "获赞最多",
        creatorName: "@real",
        thumbnailUrl: "https://images.example.com/real.jpg",
        discoveryMethod: "browser",
      },
      {
        sourceUrl: "https://www.tiktok.com/@cartoon/video/741234567891",
        title: "获赞最多",
        creatorName: "@cartoon",
        thumbnailUrl: "https://images.example.com/cartoon.jpg",
        discoveryMethod: "browser",
      },
    ],
  }, {
    classify: async () => [
      { sourceUrl: "https://www.tiktok.com/@real/video/741234567890", realCatScore: 0.84, animationScore: 0.16 },
      { sourceUrl: "https://www.tiktok.com/@cartoon/video/741234567891", realCatScore: 0.08, animationScore: 0.92 },
    ],
  });

  assert.deepEqual(result.items.map((item) => item.sourceUrl), [
    "https://www.tiktok.com/@real/video/741234567890",
  ]);
  assert.equal(result.items[0]?.discoveryScore, 84);
});

test("本地猫种模型保留达到猫类置信度门槛的真实照片", async () => {
  const result = await filterAnimalVideosByVision({
    items: [{
      sourceUrl: "https://www.tiktok.com/@cat/video/741234567892",
      title: "获赞最多",
      creatorName: "@cat",
      thumbnailUrl: "https://images.example.com/cat.jpg",
      discoveryMethod: "browser",
    }],
  }, {
    classify: async () => [{
      sourceUrl: "https://www.tiktok.com/@cat/video/741234567892",
      realCatScore: 0.31,
      animationScore: 0.69,
    }],
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]?.discoveryScore, 31);
});

test("没有可识别封面时不会自动放行候选", async () => {
  const result = await filterAnimalVideosByVision({
    items: [{
      sourceUrl: "https://www.tiktok.com/@unknown/video/741234567893",
      title: "获赞最多",
      creatorName: "@unknown",
      discoveryMethod: "browser",
    }],
  });

  assert.deepEqual(result.items, []);
});

test("本地视觉运行器下载封面并读取 Python 的识别结果", async () => {
  const temporaryRoot = mkdtempSync(path.join(process.cwd(), "data", "animal-vision-test-"));
  try {
    let command = "";
    let args: string[] = [];
    const result = await classifyAnimalPreviewImages([{
      sourceUrl: "https://www.tiktok.com/@real/video/741234567890",
      thumbnailUrl: "https://images.example.com/real.jpg",
    }], {
      temporaryRoot,
      pythonPath: "python",
      fetch: async () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
        headers: { "content-type": "image/jpeg" },
      }),
      execute: async (nextCommand, nextArgs) => {
        command = nextCommand;
        args = nextArgs;
        return { stdout: JSON.stringify([{ realCatScore: 0.81, animationScore: 0.19 }]), stderr: "" };
      },
    });

    assert.match(command, /python/i);
    assert.match(args[0] ?? "", /animal-vision-classify\.py$/);
    assert.equal(result[0]?.realCatScore, 0.81);
    assert.equal(result[0]?.animationScore, 0.19);
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

test("本地视觉运行器可读取浏览器生成的视频画面截图", async () => {
  const fileName = "vision-filter-local-preview-test.jpg";
  const previewDirectory = path.join(process.cwd(), "public", "generated", "animal", "discovery-previews");
  const previewPath = path.join(previewDirectory, fileName);
  mkdirSync(previewDirectory, { recursive: true });
  writeFileSync(previewPath, new Uint8Array([0xff, 0xd8, 0xff]));
  try {
    const result = await classifyAnimalPreviewImages([{
      sourceUrl: "https://www.tiktok.com/@real/video/741234567894",
      thumbnailUrl: `/generated/animal/discovery-previews/${fileName}`,
    }], {
      pythonPath: "python",
      fetch: async () => { throw new Error("本地截图不应通过网络下载"); },
      execute: async (_command, args) => {
        assert.match(args[1] ?? "", /preview-.*\\0\.jpg$/);
        return { stdout: JSON.stringify([{ realCatScore: 0.82, animationScore: 0.18 }]), stderr: "" };
      },
    });

    assert.equal(result[0]?.realCatScore, 0.82);
  } finally {
    unlinkSync(previewPath);
  }
});
