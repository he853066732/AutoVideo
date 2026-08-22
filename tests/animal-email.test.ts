import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { buildAnimalEmailMessages } from "../lib/animal-video/email";
import { getEmailDeliveryConfig } from "../lib/email-delivery/config";
import type { AnimalEditProject } from "../lib/animal-video/types";

const project: AnimalEditProject = {
  id: "animal-mail-project",
  title: "今天也被小动物治愈",
  status: "rendered",
  landscapeVideoPath: "/generated/animal/animal-mail-project/video-landscape.mp4",
  portraitVideoPath: "/generated/animal/animal-mail-project/video-portrait.mp4",
  landscapeCoverPath: "/generated/animal/animal-mail-project/cover-landscape.jpg",
  portraitCoverPath: "/generated/animal/animal-mail-project/cover-portrait.jpg",
  sourceManifestPath: "/generated/animal/animal-mail-project/sources.json",
  createdAt: "2026-08-22T00:00:00.000Z",
  updatedAt: "2026-08-22T00:00:00.000Z",
  items: [{
    projectId: "animal-mail-project",
    candidateId: "animal-source",
    sortOrder: 0,
    inSeconds: 1,
    outSeconds: 7,
    candidate: {
      id: "animal-source",
      sourcePlatform: "tiktok",
      externalId: "741234567890",
      sourceUrl: "https://www.tiktok.com/@cat/video/741234567890",
      title: "小猫第一次玩纸箱",
      creatorName: "Cat Home",
      creatorHandle: "@cat",
      rightsBasis: "authorized",
      rightsNote: "原作者书面授权",
      status: "downloaded",
      createdAt: "2026-08-22T00:00:00.000Z",
      updatedAt: "2026-08-22T00:00:00.000Z",
    },
  }],
};

test("动物项目生成横竖两封邮件并附对应成片、封面和来源清单", () => {
  const root = "D:\\mail-root";
  const config = getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" });
  const messages = buildAnimalEmailMessages(project, config, {
    root,
    fileSize: () => 1024,
  });

  assert.equal(messages.length, 2);
  assert.deepEqual(messages.map((message) => message.subject), [
    "【可爱动物成片·横版】今天也被小动物治愈",
    "【可爱动物成片·竖版】今天也被小动物治愈",
  ]);
  assert.deepEqual(
    messages.map((message) => message.attachments.map((attachment) => attachment.filename)),
    [
      ["可爱动物合集-横版.mp4", "可爱动物合集-横版首帧.jpg", "素材来源.json"],
      ["可爱动物合集-竖版.mp4", "可爱动物合集-竖版首帧.jpg", "素材来源.json"],
    ],
  );
  assert.equal(
    messages[0]!.attachments[0]!.path,
    path.join(root, "generated/animal/animal-mail-project/video-landscape.mp4"),
  );
  assert.match(messages[0]!.text, /TikTok · Cat Home @cat/);
  assert.match(messages[0]!.text, /权利依据：已获作者授权（原作者书面授权）/);
  assert.match(messages[0]!.text, /https:\/\/www\.tiktok\.com\/@cat\/video\/741234567890/);
});

test("单个方向附件总量超过上限时拒绝发送", () => {
  const config = getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" });
  assert.throws(
    () => buildAnimalEmailMessages(project, config, {
      root: "D:\\mail-root",
      fileSize: () => config.maxAttachmentBytes,
    }),
    /横版邮件附件超过 18MB/,
  );
});
