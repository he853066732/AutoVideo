import { segmentSensitiveText } from "./sensitive-masking";
import type { Candidate, PublicationPlatform } from "./types";

type TitleCandidate = Pick<Candidate, "title" | "board" | "platform">;

const TITLE_LIMITS: Record<PublicationPlatform, number> = {
  bilibili: 70,
  douyin: 30,
  wechat_channels: 16,
};
const PTT_TITLE_SUFFIX = "》》";
const PTT_TITLE_PREFIXES: Record<PublicationPlatform, string> = {
  bilibili: "《湾湾阴间论坛热议：《",
  douyin: "《湾湾阴间论坛热议：《",
  wechat_channels: "《论坛热议：《",
};

const LEADING_PTT_PREFIX = /^(?:(?:re|fw|fwd)\s*[:：]\s*|(?:轉錄|转录)\s*[:：]?\s*|\[[^\]\r\n]{1,16}\]\s*|【[^】\r\n]{1,16}】\s*)/iu;

export function cleanSourceTitle(value: string) {
  let title = [...value]
    .map((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127 ? " " : character;
    })
    .join("")
    .replace(/https?:\/\/\S+/giu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  let previous = "";
  while (title && title !== previous) {
    previous = title;
    title = title.replace(LEADING_PTT_PREFIX, "").trim();
  }
  return title
    .replace(/([!?！？。])\1+/gu, "$1")
    .replace(/^[\s|｜:：\-—_·•]+/gu, "")
    .replace(/[\s|｜:：\-—_·•]+$/gu, "")
    .trim();
}

export function maskPublishTitle(value: string, blockedWords: string[]) {
  const masked = segmentSensitiveText(value, blockedWords).map((segment) => {
    if (segment.kind === "plain") return segment.text;
    if (segment.kind === "china") return "大陆";
    if (segment.kind === "taiwan") return "島內";
    return "＊".repeat([...segment.text].length);
  }).join("");
  return masked.replace(/大陆(?:大陆|大陸)/gu, "大陆");
}

function fallbackTitle(candidate: TitleCandidate) {
  const source = candidate.board?.trim() || (candidate.platform === "ptt" ? "PTT" : "热点");
  return `${source}热门讨论`;
}

function truncateTitle(value: string, limit: number, marker = "…") {
  const characters = [...value.trim()];
  if (characters.length <= limit) return characters.join("");
  const markerLength = [...marker].length;
  const prefix = characters
    .slice(0, Math.max(1, limit - markerLength))
    .join("")
    .replace(/[\s,，。.!！?？:：;；|｜\-—_·•]+$/gu, "");
  return `${[...prefix].slice(0, Math.max(1, limit - markerLength)).join("")}${marker}`;
}

function wrapPttTitle(value: string, platform: PublicationPlatform) {
  const prefix = PTT_TITLE_PREFIXES[platform];
  const limit = TITLE_LIMITS[platform];
  const fixedLength = [...prefix, ...PTT_TITLE_SUFFIX].length;
  const innerLimit = Math.max(1, limit - fixedLength);
  const marker = platform === "wechat_channels" ? "" : "…";
  return `${prefix}${truncateTitle(value, innerLimit, marker)}${PTT_TITLE_SUFFIX}`;
}

function sourceHeadline(candidate: TitleCandidate) {
  return cleanSourceTitle(candidate.title) || fallbackTitle(candidate);
}

export function buildPlatformTitle(
  candidate: TitleCandidate,
  platform: PublicationPlatform,
  blockedWords: string[],
) {
  const cleaned = sourceHeadline(candidate);
  let title = maskPublishTitle(cleaned, blockedWords).trim() || fallbackTitle(candidate);
  if (candidate.platform === "ptt") {
    return wrapPttTitle(title, platform);
  }
  if (platform === "wechat_channels" && [...title].length < 6) {
    title = `${title}｜PTT热议`;
  }
  return truncateTitle(title, TITLE_LIMITS[platform]);
}
