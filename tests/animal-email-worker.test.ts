import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import * as database from "../lib/database";
import { runAnimalEmailDeliveryOnce } from "../lib/animal-video/email-worker";
import {
  createAnimalEditProject,
  getAnimalDashboardSnapshot,
  importAnimalCandidate,
  queueAnimalEmailDelivery,
  recordAnimalAsset,
  reviewAnimalCandidate,
  updateAnimalEditProject,
} from "../lib/animal-video/repository";
import { getEmailDeliveryConfig } from "../lib/email-delivery/config";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "animal-email-worker-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");

after(() => {
  database.closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

function createRenderedProject(externalId: string, sha: string) {
  const candidate = importAnimalCandidate({
    sourceUrl: `https://www.youtube.com/watch?v=${externalId}`,
    title: `动物邮件素材 ${externalId}`,
    creatorName: "Animal Creator",
    rightsBasis: "owned",
    rightsNote: "本人拍摄",
  }).candidate;
  reviewAnimalCandidate(candidate.id, "approve");
  recordAnimalAsset(candidate.id, {
    localPath: `data/animal-media/${candidate.id}/source.mp4`,
    sha256: sha.repeat(64),
    durationSeconds: 10,
    width: 1080,
    height: 1920,
    hasAudio: true,
    fileSizeBytes: 100,
  });
  const project = createAnimalEditProject({
    title: `动物邮件 ${externalId}`,
    items: [{ candidateId: candidate.id, inSeconds: 0, outSeconds: 5 }],
  });
  updateAnimalEditProject(project.id, {
    status: "rendered",
    landscapeVideoPath: `/generated/animal/${project.id}/video-landscape.mp4`,
    portraitVideoPath: `/generated/animal/${project.id}/video-portrait.mp4`,
    landscapeCoverPath: `/generated/animal/${project.id}/cover-landscape.jpg`,
    portraitCoverPath: `/generated/animal/${project.id}/cover-portrait.jpg`,
    sourceManifestPath: `/generated/animal/${project.id}/sources.json`,
  });
  queueAnimalEmailDelivery(project.id, "853066732@qq.com");
  return project.id;
}

test("竖版失败后的下一次执行只补发竖版", async () => {
  const projectId = createRenderedProject("partial-retry", "4");
  const sentOrientations: string[] = [];
  let portraitAttempts = 0;
  const send = async (
    _project: unknown,
    _config: unknown,
    orientation: "landscape" | "portrait",
  ) => {
    sentOrientations.push(orientation);
    if (orientation === "portrait" && portraitAttempts++ === 0) {
      throw new Error("竖版 SMTP 暂时失败");
    }
    return `${orientation}-message-id`;
  };
  const config = getEmailDeliveryConfig({ EMAIL_SMTP_AUTH_CODE: "test-auth-code" });

  const first = await runAnimalEmailDeliveryOnce({ config, send });
  assert.equal(first.status, "failed");
  assert.deepEqual(sentOrientations, ["landscape", "portrait"]);
  let snapshot = getAnimalDashboardSnapshot();
  assert.equal(snapshot.emailDeliveries[0]?.landscapeMessageId, "landscape-message-id");
  assert.equal(snapshot.emailDeliveries[0]?.portraitMessageId, undefined);
  assert.equal(snapshot.projects.find((project) => project.id === projectId)?.status, "rendered");

  const second = await runAnimalEmailDeliveryOnce({ config, send });
  assert.equal(second.status, "sent");
  assert.deepEqual(sentOrientations, ["landscape", "portrait", "portrait"]);
  snapshot = getAnimalDashboardSnapshot();
  assert.equal(snapshot.emailDeliveries[0]?.attemptCount, 2);
  assert.equal(snapshot.projects.find((project) => project.id === projectId)?.status, "emailed");
});

test("缺少 SMTP 授权码时不领取动物邮件任务", async () => {
  createRenderedProject("missing-config", "5");
  const result = await runAnimalEmailDeliveryOnce({
    config: getEmailDeliveryConfig({}),
    async send() {
      throw new Error("不应调用发送器");
    },
  });

  assert.equal(result.status, "configuration_required");
  const queued = getAnimalDashboardSnapshot().emailDeliveries
    .find((delivery) => delivery.status === "queued");
  assert.equal(queued?.attemptCount, 0);
});
