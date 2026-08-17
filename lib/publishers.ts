import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { buildPlatformTitle } from "./content-packaging";
import { getCandidate } from "./database";
import { loadSensitiveMaskingConfig } from "./sensitive-masking";

function safeTitle(value: string) {
  const printable = [...value].filter((character) => character.charCodeAt(0) >= 32).join("");
  return printable.replace(/[<>:"/\\|?*]/g, "_").slice(0, 70);
}

export function createUploadBundle(candidateId: string) {
  const candidate = getCandidate(candidateId);
  if (!candidate) throw new Error("候选内容不存在");
  if (!candidate.videoPath || !candidate.screenshotPath) throw new Error("候选内容还没有生成横屏视频");
  if (!candidate.verticalVideoPath || !candidate.verticalScreenshotPath) {
    throw new Error("候选内容还没有生成竖屏视频，请重新生成横竖双版");
  }

  const screening = loadSensitiveMaskingConfig();
  const titles = {
    bilibili: buildPlatformTitle(candidate, "bilibili", screening.blockedWords),
    douyin: buildPlatformTitle(candidate, "douyin", screening.blockedWords),
    wechatChannels: buildPlatformTitle(candidate, "wechat_channels", screening.blockedWords),
  };
  const exportDir = path.join(
    process.cwd(),
    "exports",
    `${safeTitle(titles.bilibili)}_${candidateId.slice(0, 8)}`,
  );
  mkdirSync(exportDir, { recursive: true });
  const videoSource = path.join(process.cwd(), "public", candidate.videoPath.replace(/^\//, ""));
  const posterSource = path.join(process.cwd(), "public", candidate.screenshotPath.replace(/^\//, ""));
  const verticalVideoSource = path.join(
    process.cwd(),
    "public",
    candidate.verticalVideoPath.replace(/^\//, ""),
  );
  const verticalPosterSource = path.join(
    process.cwd(),
    "public",
    candidate.verticalScreenshotPath.replace(/^\//, ""),
  );
  copyFileSync(videoSource, path.join(exportDir, "video.mp4"));
  copyFileSync(posterSource, path.join(exportDir, "cover.png"));
  copyFileSync(verticalVideoSource, path.join(exportDir, "video-vertical.mp4"));
  copyFileSync(verticalPosterSource, path.join(exportDir, "cover-vertical.png"));

  const description = [
    candidate.translatedText.replace(/^【待配置翻译服务】/, ""),
    "",
    `来源：${candidate.sourceUrl}`,
    "AI辅助翻译 / 内容筛选与重新排版 / 屏蔽词处理 / 背景音乐 / 无旁白",
  ].join("\r\n");
  writeFileSync(path.join(exportDir, "title.txt"), titles.bilibili, { encoding: "utf8" });
  writeFileSync(path.join(exportDir, "title-bilibili.txt"), titles.bilibili, { encoding: "utf8" });
  writeFileSync(path.join(exportDir, "title-douyin.txt"), titles.douyin, { encoding: "utf8" });
  writeFileSync(
    path.join(exportDir, "title-wechat-channels.txt"),
    titles.wechatChannels,
    { encoding: "utf8" },
  );
  writeFileSync(path.join(exportDir, "description.txt"), description, { encoding: "utf8" });
  writeFileSync(
    path.join(exportDir, "source.json"),
    `${JSON.stringify({
      platform: candidate.platform,
      externalId: candidate.externalId,
      sourceUrl: candidate.sourceUrl,
      author: candidate.authorHandle ?? candidate.authorName,
      publishedAt: candidate.publishedAt,
      publicationPolicy: {
        bilibili: "self_made",
        douyin: "secondary_creation",
        wechatChannels: "secondary_creation",
      },
      titles,
      mediaFiles: {
        bilibili: "video.mp4",
        douyin: "video-vertical.mp4",
        wechatChannels: "video-vertical.mp4",
      },
      generatedAt: new Date().toISOString(),
    }, null, 2)}\n`,
    { encoding: "utf8" },
  );
  return exportDir;
}
