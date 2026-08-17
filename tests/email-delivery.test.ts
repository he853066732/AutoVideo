import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import {
  emailDeliveryReadiness,
  getEmailDeliveryConfig,
} from "../lib/email-delivery/config";
import { buildCandidateEmailMessages } from "../lib/email-delivery/mailer";
import type { Candidate } from "../lib/types";

const candidate: Candidate = {
  id: "mail-candidate",
  platform: "ptt",
  externalId: "mail-candidate",
  topic: "tech",
  board: "MobileComm",
  authorName: "tester",
  sourceUrl: "https://www.ptt.cc/bbs/MobileComm/M.mail.html",
  title: "[新聞] 測試郵件成片",
  originalText: "原文",
  translatedText: "原文",
  sourceLanguage: "zh-TW",
  publishedAt: "2026-08-16T00:00:00.000Z",
  score: 88,
  riskLevel: "low",
  riskReasons: [],
  metrics: { pushes: 80, hotScore: 80, mainlandRelevance: 30 },
  replies: [],
  status: "rendered",
  screenshotPath: "/generated/mail-candidate/poster.png",
  videoPath: "/generated/mail-candidate/video.mp4",
  verticalScreenshotPath: "/generated/mail-candidate/poster-vertical.png",
  verticalVideoPath: "/generated/mail-candidate/video-vertical.mp4",
  createdAt: "2026-08-16T00:00:00.000Z",
  updatedAt: "2026-08-16T00:00:00.000Z",
};

test("QQ 邮件配置默认使用用户邮箱和安全 SMTP 端口", () => {
  const config = getEmailDeliveryConfig({
    EMAIL_SMTP_AUTH_CODE: "test-auth-code",
  });

  assert.equal(config.recipient, "853066732@qq.com");
  assert.equal(config.from, "853066732@qq.com");
  assert.equal(config.smtp.host, "smtp.qq.com");
  assert.equal(config.smtp.port, 465);
  assert.equal(config.smtp.secure, true);
  assert.equal(config.maxAttachmentBytes, 18 * 1024 * 1024);
  assert.deepEqual(emailDeliveryReadiness(config), { ready: true });
});

test("缺少 QQ SMTP 授权码时明确阻止投递", () => {
  const config = getEmailDeliveryConfig({});

  assert.deepEqual(emailDeliveryReadiness(config), {
    ready: false,
    reason: "尚未配置 EMAIL_SMTP_AUTH_CODE（QQ 邮箱 SMTP 授权码）",
  });
});

test("横版和竖版生成两封独立邮件并分别携带首屏", () => {
  const root = "D:\\mail-root";
  const config = getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" });
  const messages = buildCandidateEmailMessages(candidate, config, {
    root,
    fileSize(pathname) {
      assert.ok(pathname.startsWith(root));
      return 1024;
    },
  });

  assert.equal(messages.length, 2);
  assert.deepEqual(messages.map((message) => message.to), [config.recipient, config.recipient]);
  assert.deepEqual(messages.map((message) => message.subject), [
    "【PTT成片·横版】測試郵件成片",
    "【PTT成片·竖版】測試郵件成片",
  ]);
  assert.deepEqual(
    messages.map((message) => message.attachments.map((attachment) => attachment.filename)),
    [
      ["B站横版.mp4", "B站横版首屏.png"],
      ["抖音视频号竖版.mp4", "抖音视频号竖版首屏.png"],
    ],
  );
  assert.equal(messages[0]!.attachments[0]!.path, path.join(root, "generated/mail-candidate/video.mp4"));
  assert.match(
    messages[0]!.text,
    /B站标题：《湾湾阴间论坛热议：《測試郵件成片》》/,
  );
  assert.match(
    messages[0]!.text,
    /B站简介：\nPTT 网友热议「测试邮件成片」。\n原文/,
  );
  assert.match(
    messages[1]!.text,
    /抖音标题：《湾湾阴间论坛热议：《測試郵件成片》》/,
  );
  assert.match(
    messages[1]!.text,
    /抖音简介：\nPTT 网友热议「测试邮件成片」。\n原文/,
  );
  assert.match(
    messages[1]!.text,
    /视频号标题：《论坛热议：《測試郵件成片》》/,
  );
  assert.match(
    messages[1]!.text,
    /视频号简介：\nPTT 网友热议「测试邮件成片」。\n原文/,
  );
  assert.match(messages[0]!.text, /热度：80/);
  assert.match(messages[0]!.text, /https:\/\/www\.ptt\.cc/);
});

test("单封附件超过安全上限时拒绝发送而不是静默压缩", () => {
  const config = getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" });

  assert.throws(
    () => buildCandidateEmailMessages(candidate, config, {
      root: "D:\\mail-root",
      fileSize: () => config.maxAttachmentBytes + 1,
    }),
    /横版邮件附件超过 18MB/,
  );
});
