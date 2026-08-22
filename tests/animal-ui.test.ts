import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";

import { AnimalVideoStudio } from "../components/animal-video-studio";
import { StudioDashboard } from "../components/studio-dashboard";
import type { AnimalDashboardSnapshot } from "../lib/animal-video/types";
import type { DashboardSnapshot } from "../lib/types";

const candidate = {
  id: "animal-ui-candidate",
  sourcePlatform: "youtube" as const,
  externalId: "abc123",
  sourceUrl: "https://youtu.be/abc123",
  title: "小猫看雪",
  creatorName: "Cat Home",
  rightsBasis: "owned" as const,
  rightsNote: "本人拍摄",
  status: "downloaded" as const,
  createdAt: "2026-08-22T00:00:00.000Z",
  updatedAt: "2026-08-22T00:00:00.000Z",
  asset: {
    id: "asset-ui",
    candidateId: "animal-ui-candidate",
    localPath: "data/animal-media/animal-ui-candidate/source.mp4",
    sha256: "a".repeat(64),
    durationSeconds: 12,
    width: 1080,
    height: 1920,
    hasAudio: true,
    fileSizeBytes: 100,
    createdAt: "2026-08-22T00:00:00.000Z",
  },
};

const emptyDashboard: DashboardSnapshot = {
  summary: { total: 0, pending: 0, ready: 0, published: 0, emailed: 0, highScore: 0 },
  candidates: [],
  publications: [],
  emailDeliveries: [],
  mode: "demo",
  minimumHotScore: 65,
  minimumComments: 10,
  minimumForumHeat: 10,
};

test("主工作台真实渲染制作中心和发布中心切换", () => {
  const html = renderToStaticMarkup(React.createElement(StudioDashboard, {
    initialData: emptyDashboard,
  }));
  assert.match(html, />制作中心</);
  assert.match(html, />发布中心</);
});

test("制作模式真实渲染四平台导入、权利选项和片段入出点", () => {
  const snapshot: AnimalDashboardSnapshot = {
    candidates: [candidate],
    projects: [],
    emailDeliveries: [],
    discoverySources: [],
    discoveryRuns: [],
  };
  const html = renderToStaticMarkup(React.createElement(AnimalVideoStudio, {
    mode: "production",
    initialSnapshot: snapshot,
  }));

  assert.match(html, /可爱动物素材/);
  assert.match(html, /YouTube/);
  assert.match(html, /TikTok/);
  assert.match(html, /抖音/);
  assert.match(html, /小红书/);
  assert.match(html, /本人拥有/);
  assert.match(html, /作者授权/);
  assert.match(html, /许可素材/);
  assert.match(html, /尚未确认/);
  assert.match(html, /入点（秒）/);
  assert.match(html, /出点（秒）/);
  assert.match(html, /创建剪辑项目/);
  assert.match(html, /自动发现/);
  assert.match(html, /添加发现来源/);
});

test("发布模式真实渲染动物成片链接和邮件动作", () => {
  const snapshot: AnimalDashboardSnapshot = {
    candidates: [candidate],
    projects: [{
      id: "animal-ui-project",
      title: "今天也被小动物治愈",
      status: "rendered",
      landscapeVideoPath: "/generated/animal/animal-ui-project/video-landscape.mp4",
      portraitVideoPath: "/generated/animal/animal-ui-project/video-portrait.mp4",
      landscapeCoverPath: "/generated/animal/animal-ui-project/cover-landscape.jpg",
      portraitCoverPath: "/generated/animal/animal-ui-project/cover-portrait.jpg",
      sourceManifestPath: "/generated/animal/animal-ui-project/sources.json",
      createdAt: "2026-08-22T00:00:00.000Z",
      updatedAt: "2026-08-22T00:00:00.000Z",
      items: [{
        projectId: "animal-ui-project",
        candidateId: candidate.id,
        sortOrder: 0,
        inSeconds: 0,
        outSeconds: 6,
        candidate,
        asset: candidate.asset,
      }],
    }],
    emailDeliveries: [],
    discoverySources: [],
    discoveryRuns: [],
  };
  const html = renderToStaticMarkup(React.createElement(AnimalVideoStudio, {
    mode: "publishing",
    initialSnapshot: snapshot,
  }));

  assert.match(html, /今天也被小动物治愈/);
  assert.match(html, /video-landscape\.mp4/);
  assert.match(html, /video-portrait\.mp4/);
  assert.match(html, /发送横竖成片到邮箱/);
  assert.match(html, /素材来源清单/);
});
