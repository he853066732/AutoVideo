import path from "node:path";

import OpenCC from "opencc-js";

import {
  buildPlatformTitle,
  cleanSourceTitle,
  maskPublishTitle,
} from "../content-packaging";
import { loadSensitiveMaskingConfig } from "../sensitive-masking";
import type { Candidate, PublicationPlatform } from "../types";
import type { PublishPayload } from "./types";

const DESCRIPTION_LIMITS: Record<PublicationPlatform, number> = {
  bilibili: 2_000,
  douyin: 1_000,
  wechat_channels: 1_000,
};
const toSimplifiedChinese = OpenCC.Converter({ from: "twp", to: "cn" });

function tagsFor(candidate: Candidate) {
  const topicTags = candidate.topic === "tech"
    ? ["科技", "数码"]
    : candidate.topic === "gaming"
      ? ["游戏", "游戏资讯"]
      : ["热门", "资讯"];
  return [...topicTags, candidate.platform === "ptt" ? "PTT" : "X平台"];
}

function truncateDescription(value: string, limit: number) {
  const characters = [...value.trim()];
  if (characters.length <= limit) return characters.join("");
  return `${characters.slice(0, Math.max(1, limit - 1)).join("").trimEnd()}…`;
}

const PTT_NEWS_BODY_MARKER = /^(?:\d+[.、]\s*)?(?:原文內容|完整新聞內文)\s*(?:[:：].*)?$/u;
const PTT_NEWS_TRAILING_SECTION = /^(?:\d+[.、]\s*)?(?:完整新聞連結|原文連結|備註)\s*[:：]/u;
const PTT_TEMPLATE_FIELD = /^(?:\d+[.、]\s*)?(?:文章標題|原文標題|原文連結|發布時間|記者署名|媒體來源|完整新聞標題)\s*(?:[:：].*)?$/u;
const PTT_TEMPLATE_HEADLINE_FIELD = /^(?:\d+[.、]\s*)?(?:原文標題|完整新聞標題)\s*[:：]\s*(.*)$/u;

function summarizeText(value: string, limit = 220) {
  const compact = value
    .replace(/https?:\/\/\S+/giu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  const characters = [...compact];
  if (characters.length <= limit) return compact;
  const prefix = characters.slice(0, limit).join("");
  const sentenceEnd = Math.max(
    prefix.lastIndexOf("。"),
    prefix.lastIndexOf("！"),
    prefix.lastIndexOf("？"),
    prefix.lastIndexOf("!"),
    prefix.lastIndexOf("?"),
  );
  if (sentenceEnd >= 80) return prefix.slice(0, sentenceEnd + 1).trim();
  return `${characters.slice(0, Math.max(1, limit - 1)).join("").trimEnd()}…`;
}

function pttTemplateHeadline(lines: string[], contentMarkerIndex: number) {
  const headerLines = contentMarkerIndex >= 0 ? lines.slice(0, contentMarkerIndex) : lines;
  for (let index = 0; index < headerLines.length; index += 1) {
    const match = PTT_TEMPLATE_HEADLINE_FIELD.exec(headerLines[index]);
    if (!match) continue;
    const inlineValue = match[1].trim();
    if (inlineValue && !/(?:請|勿|此行|刪除|規定|规定)/u.test(inlineValue)) {
      return inlineValue;
    }
    const nextLine = headerLines[index + 1]?.trim();
    if (nextLine && !PTT_TEMPLATE_FIELD.test(nextLine) && !/^https?:\/\//iu.test(nextLine)) {
      return nextLine;
    }
  }
  return undefined;
}

function pttDescriptionBody(candidate: Candidate, blockedWords: string[]) {
  const lines = candidate.translatedText
    .replace(/^【待配置翻译服务】/, "")
    .split(/\r?\n/gu)
    .map((line) => line.trim())
    .filter(Boolean);
  const contentMarkerIndex = lines.findIndex((line) => PTT_NEWS_BODY_MARKER.test(line));
  let contentLines = contentMarkerIndex >= 0 ? lines.slice(contentMarkerIndex + 1) : lines;
  const trailingSectionIndex = contentLines.findIndex(
    (line) => PTT_NEWS_TRAILING_SECTION.test(line) || line === "--" || /^※\s*發信站/u.test(line),
  );
  if (trailingSectionIndex >= 0) contentLines = contentLines.slice(0, trailingSectionIndex);

  const cleanHeadline = cleanSourceTitle(
    pttTemplateHeadline(lines, contentMarkerIndex) || candidate.title,
  );
  const content = contentLines
    .filter((line) => !PTT_TEMPLATE_FIELD.test(line))
    .filter((line) => !/^https?:\/\//iu.test(line))
    .filter((line) => cleanSourceTitle(line) !== cleanHeadline)
    .join("");
  const headline = maskPublishTitle(
    cleanHeadline || `${candidate.board?.trim() || "PTT"}熱門討論`,
    blockedWords,
  );
  const summary = summarizeText(content);
  return [
    `PTT 網友熱議「${headline}」。`,
    summary || "影片整理原帖重點與熱門留言。",
  ].join("\n");
}

function descriptionFor(
  candidate: Candidate,
  platform: PublicationPlatform,
  blockedWords: string[],
) {
  const body = candidate.platform === "ptt"
    ? pttDescriptionBody(candidate, blockedWords)
    : candidate.translatedText.replace(/^【待配置翻译服务】/, "").trim();
  return truncateDescription(toSimplifiedChinese(body), DESCRIPTION_LIMITS[platform]);
}

export function buildPublishPayload(
  candidate: Candidate,
  bundleDir: string,
  platform: PublicationPlatform,
): PublishPayload {
  const screening = loadSensitiveMaskingConfig();
  const title = buildPlatformTitle(candidate, platform, screening.blockedWords);
  const tags = tagsFor(candidate);
  const description = descriptionFor(candidate, platform, screening.blockedWords);
  const isLandscape = platform === "bilibili";

  return {
    candidateId: candidate.id,
    platform,
    title,
    description,
    tags,
    videoPath: path.join(bundleDir, isLandscape ? "video.mp4" : "video-vertical.mp4"),
    coverPath: path.join(bundleDir, isLandscape ? "cover.png" : "cover-vertical.png"),
    sourceUrl: candidate.sourceUrl,
    declaration: platform === "bilibili" ? "self_made" : "secondary_creation",
  };
}
