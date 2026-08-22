import assert from "node:assert/strict";
import test from "node:test";

import {
  animalApiError,
  parseAnimalImportPayload,
  parseAnimalProjectPayload,
  parseAnimalReviewPayload,
} from "../lib/animal-video/contracts";

test("动物素材导入请求会清理文本并验证来源与权利枚举", () => {
  assert.deepEqual(parseAnimalImportPayload({
    sourceUrl: " https://youtu.be/abc123 ",
    title: " 小猫看雪 ",
    creatorName: " Cat Home ",
    creatorHandle: " @cat ",
    rightsBasis: "authorized",
    rightsNote: " 邮件授权 ",
  }), {
    sourceUrl: "https://youtu.be/abc123",
    title: "小猫看雪",
    creatorName: "Cat Home",
    creatorHandle: "@cat",
    rightsBasis: "authorized",
    rightsNote: "邮件授权",
  });
  assert.throws(
    () => parseAnimalImportPayload({
      sourceUrl: "https://example.com/cat.mp4",
      title: "猫",
      creatorName: "作者",
      rightsBasis: "owned",
    }),
    /暂不支持/,
  );
  assert.throws(
    () => parseAnimalImportPayload({
      sourceUrl: "https://youtu.be/abc123",
      title: "猫",
      creatorName: "作者",
      rightsBasis: "borrowed",
    }),
    /权利依据/,
  );
});

test("剪辑项目请求保留有效数字并拒绝空数组和非数字入点", () => {
  assert.deepEqual(parseAnimalProjectPayload({
    title: " 动物合集 ",
    items: [
      { candidateId: "candidate-1", inSeconds: 1.25, outSeconds: 7.5 },
    ],
  }), {
    title: "动物合集",
    items: [{ candidateId: "candidate-1", inSeconds: 1.25, outSeconds: 7.5 }],
  });
  assert.throws(
    () => parseAnimalProjectPayload({ title: "空项目", items: [] }),
    /一到五段/,
  );
  assert.throws(
    () => parseAnimalProjectPayload({
      title: "错误项目",
      items: [{ candidateId: "candidate-1", inSeconds: "one", outSeconds: 5 }],
    }),
    /有效数字/,
  );
});

test("审核请求和 API 错误会映射到稳定 HTTP 语义", () => {
  assert.deepEqual(parseAnimalReviewPayload({ action: "approve" }), { action: "approve" });
  assert.throws(() => parseAnimalReviewPayload({ action: "publish" }), /审核动作/);
  assert.deepEqual(animalApiError(new Error("动物素材候选不存在")), {
    status: 404,
    message: "动物素材候选不存在",
  });
  assert.deepEqual(animalApiError(new Error("动物素材必须审核通过后才能下载")), {
    status: 409,
    message: "动物素材必须审核通过后才能下载",
  });
  assert.deepEqual(animalApiError(new Error("素材标题不能为空")), {
    status: 400,
    message: "素材标题不能为空",
  });
  assert.deepEqual(animalApiError(new Error("yt-dlp 执行失败"), 500), {
    status: 500,
    message: "yt-dlp 执行失败",
  });
});
