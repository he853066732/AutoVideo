import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import {
  claimNextPublishingTask,
  createPublishingTask,
  createPublishingTaskIfAbsent,
  listPublishingTasks,
  updatePublishingTask,
} from "../lib/publishing/repository";
import { resolvePublishingVideoFile } from "../lib/publishing/video-file";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "publishing-tasks-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

test("同一条视频不会重复创建发布任务", () => {
  const input = { platform: "douyin" as const, videoPath: "./data/animal-media/cat/video.mp4", sourceUrl: "https://www.tiktok.com/@cat/video/123", title: "真实猫", tags: ["萌宠", "猫"] };
  const first = createPublishingTaskIfAbsent(input);
  const second = createPublishingTaskIfAbsent(input);
  assert.equal(second.id, first.id);
  assert.equal(second.sourceUrl, input.sourceUrl);
});

test("安卓设备可依次领取并更新发布任务", () => {
  const created = createPublishingTask({
    platform: "bilibili",
    videoPath: "./public/generated/animal/demo/portrait.mp4",
    sourceUrl: "https://www.tiktok.com/@cat/video/456",
    title: "测试标题",
    description: "测试简介",
    tags: ["萌宠", "萌宠", "猫"],
  });
  assert.equal(created.status, "queued");
  assert.deepEqual(created.tags, ["萌宠", "猫"]);
  assert.equal(created.sourceUrl, "https://www.tiktok.com/@cat/video/456");

  const claimed = claimNextPublishingTask("xiaomi-vermeer", "bilibili");
  assert.equal(claimed?.id, created.id);
  assert.equal(claimed?.status, "claimed");
  assert.equal(claimNextPublishingTask("xiaomi-vermeer", "bilibili")?.id, created.id);
  assert.equal(claimNextPublishingTask("second-device", "bilibili"), undefined);

  const waiting = updatePublishingTask(created.id, {
    status: "waiting_for_confirmation",
    lastStep: "B站发布表单已填写",
  });
  assert.equal(waiting?.status, "waiting_for_confirmation");
  assert.equal(listPublishingTasks()[0].lastStep, "B站发布表单已填写");
});

test("上传中或等待人工确认的任务不会让设备领取下一条并重复投稿", () => {
  const uploading = createPublishingTask({
    platform: "xiaohongshu",
    videoPath: "./data/animal-media/uploading/video.mp4",
    title: "上传中的任务",
  });
  claimNextPublishingTask("at-most-once-device", "xiaohongshu");
  updatePublishingTask(uploading.id, { status: "uploading", lastStep: "发布前已锁定" });
  const resumed = claimNextPublishingTask("at-most-once-device", "xiaohongshu");
  assert.equal(resumed?.id, uploading.id);
  assert.equal(resumed?.status, "uploading");
});

test("四平台自动轮次按同一视频路径领取，不会因队列积压串片", () => {
  const firstPath = "./data/animal-media/bundle-first/video.mp4";
  const secondPath = "./data/animal-media/bundle-second/video.mp4";
  createPublishingTask({ platform: "douyin", videoPath: firstPath, title: "同轮视频" });
  createPublishingTask({ platform: "douyin", videoPath: secondPath, title: "下一轮视频" });
  createPublishingTask({ platform: "wechat_channels", videoPath: secondPath, title: "较早的其他任务" });
  const expected = createPublishingTask({ platform: "wechat_channels", videoPath: firstPath, title: "同轮视频" });
  const claimed = claimNextPublishingTask("bundle-device", "wechat_channels", firstPath);
  assert.equal(claimed?.id, expected.id);
  assert.equal(claimed?.videoPath, path.resolve(firstPath));
});

test("安卓端只能下载项目目录内存在的发布视频", () => {
  const videoPath = path.join(process.cwd(), "data", "publishing-route-test.mp4");
  writeFileSync(videoPath, Buffer.from("video"));
  try {
    const task = createPublishingTask({ platform: "bilibili", videoPath, title: "文件测试" });
    const resolved = resolvePublishingVideoFile(task.id);
    assert.equal(resolved.videoPath, videoPath);
    assert.equal(resolved.size, 5);
  } finally {
    rmSync(videoPath, { force: true });
  }
});
