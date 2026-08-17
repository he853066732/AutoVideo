import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { getEmailDeliveryConfig } from "../lib/email-delivery/config";
import { runEmailDeliveryOnce } from "../lib/email-delivery/worker";
import type { CandidateInput } from "../lib/types";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "xptt-email-worker-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
process.env.PTT_MIN_HOT_SCORE = "0";
process.env.PTT_MIN_COMMENTS = "0";

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

function createCandidate(externalId: string, rendered: boolean) {
  const input: CandidateInput = {
    platform: "ptt",
    externalId,
    topic: "tech",
    board: "MobileComm",
    authorName: "tester",
    sourceUrl: `https://www.ptt.cc/${externalId}`,
    title: externalId,
    originalText: "原文",
    translatedText: "原文",
    sourceLanguage: "zh-TW",
    publishedAt: "2026-08-16T00:00:00.000Z",
    score: 80,
    riskLevel: "low",
    riskReasons: [],
    metrics: { hotScore: 80 },
    replies: [],
  };
  database.insertCandidate(input);
  const candidate = database.getDatabase()
    .prepare("SELECT id FROM source_posts WHERE external_id = ?")
    .get(externalId) as { id: string };
  if (rendered) {
    database.updateCandidate(candidate.id, {
      status: "rendered",
      videoPath: `/generated/${candidate.id}/video.mp4`,
      screenshotPath: `/generated/${candidate.id}/poster.png`,
      verticalVideoPath: `/generated/${candidate.id}/video-vertical.mp4`,
      verticalScreenshotPath: `/generated/${candidate.id}/poster-vertical.png`,
    });
  }
  database.queueEmailDelivery(candidate.id, "853066732@qq.com");
  return candidate.id;
}

test("已有横竖成片时直接发送且不重复渲染", async () => {
  const candidateId = createCandidate("mail-worker-existing", true);
  let renderCalls = 0;
  let sendCalls = 0;

  const result = await runEmailDeliveryOnce({
    config: getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" }),
    async render() { renderCalls += 1; },
    async send(candidate, _config, orientation) {
      sendCalls += 1;
      assert.equal(candidate.id, candidateId);
      return `${orientation}-id`;
    },
  });

  assert.equal(result.status, "sent");
  assert.equal(renderCalls, 0);
  assert.equal(sendCalls, 2);
  assert.equal(database.getCandidate(candidateId)?.status, "emailed");
});

test("未成片候选先生成横竖双版再发送", async () => {
  createCandidate("mail-worker-render", false);
  let renderCalls = 0;

  const result = await runEmailDeliveryOnce({
    config: getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" }),
    async render(id) {
      renderCalls += 1;
      database.updateCandidate(id, {
        status: "rendered",
        videoPath: `/generated/${id}/video.mp4`,
        screenshotPath: `/generated/${id}/poster.png`,
        verticalVideoPath: `/generated/${id}/video-vertical.mp4`,
        verticalScreenshotPath: `/generated/${id}/poster-vertical.png`,
      });
    },
    async send(candidate, _config, orientation) {
      assert.ok(candidate.videoPath);
      assert.ok(candidate.verticalVideoPath);
      return `${orientation}-id`;
    },
  });

  assert.equal(result.status, "sent");
  assert.equal(renderCalls, 1);
});

test("发送失败保留成片并进入有限重试状态", async () => {
  const candidateId = createCandidate("mail-worker-fail", true);
  const result = await runEmailDeliveryOnce({
    config: getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" }),
    async render() {},
    async send() { throw new Error("SMTP 暂时不可用"); },
  });

  assert.equal(result.status, "failed");
  assert.match(result.message, /SMTP 暂时不可用/);
  assert.equal(database.getCandidate(candidateId)?.status, "rendered");
  const failed = database.listEmailDeliveriesForCandidate(candidateId)[0]!;
  assert.equal(failed.status, "failed");
  database.updateEmailDelivery(failed.id, { status: "sent", sentAt: new Date().toISOString() });
});

test("缺少授权码时不领取任务也不增加尝试次数", async () => {
  const candidateId = createCandidate("mail-worker-config", true);
  const result = await runEmailDeliveryOnce({
    config: getEmailDeliveryConfig({}),
    async render() { throw new Error("不应调用"); },
    async send() { throw new Error("不应调用"); },
  });

  assert.equal(result.status, "configuration_required");
  const queued = database.listEmailDeliveriesForCandidate(candidateId)[0]!;
  assert.equal(queued.attemptCount, 0);
  database.updateEmailDelivery(queued.id, { status: "sent", sentAt: new Date().toISOString() });
});

test("第二封失败后重试只补发竖版而不重复横版", async () => {
  const candidateId = createCandidate("mail-worker-partial", true);
  const sentOrientations: string[] = [];
  let portraitAttempts = 0;
  const send = async (
    _candidate: unknown,
    _config: unknown,
    orientation: "landscape" | "portrait",
  ) => {
    sentOrientations.push(orientation);
    if (orientation === "portrait" && portraitAttempts++ === 0) {
      throw new Error("竖版暂时失败");
    }
    return `${orientation}-id`;
  };

  const first = await runEmailDeliveryOnce({
    config: getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" }),
    async render() {},
    send,
  });
  assert.equal(first.status, "failed");
  assert.deepEqual(sentOrientations, ["landscape", "portrait"]);
  const partial = database.listEmailDeliveriesForCandidate(candidateId)[0]!;
  assert.equal(partial.landscapeMessageId, "landscape-id");
  assert.equal(partial.portraitMessageId, undefined);

  const second = await runEmailDeliveryOnce({
    config: getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" }),
    async render() {},
    send,
  });
  assert.equal(second.status, "sent");
  assert.deepEqual(sentOrientations, ["landscape", "portrait", "portrait"]);
});
