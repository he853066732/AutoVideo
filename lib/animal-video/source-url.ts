import { createHash } from "node:crypto";

import type { AnimalSourcePlatform } from "./types";

export interface ParsedAnimalSourceUrl {
  platform: AnimalSourcePlatform;
  externalId: string;
  normalizedUrl: string;
}

const HOSTS: Record<AnimalSourcePlatform, ReadonlySet<string>> = {
  youtube: new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]),
  tiktok: new Set([
    "tiktok.com",
    "www.tiktok.com",
    "m.tiktok.com",
    "vm.tiktok.com",
    "vt.tiktok.com",
  ]),
  douyin: new Set(["douyin.com", "www.douyin.com", "v.douyin.com"]),
  xiaohongshu: new Set([
    "xiaohongshu.com",
    "www.xiaohongshu.com",
    "xhslink.com",
    "www.xhslink.com",
  ]),
};

const SHORT_LINK_HOSTS = new Set([
  "vm.tiktok.com",
  "vt.tiktok.com",
  "v.douyin.com",
  "xhslink.com",
  "www.xhslink.com",
]);

const TRACKING_PARAMETERS = new Set([
  "si",
  "feature",
  "share_source",
  "share_platform",
  "share_app_id",
  "share_from_user_hidden",
  "timestamp",
]);

function platformForHost(hostname: string) {
  return (Object.entries(HOSTS) as Array<[AnimalSourcePlatform, ReadonlySet<string>]>)
    .find(([, hosts]) => hosts.has(hostname))?.[0];
}

function normalizedUrl(url: URL) {
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (name.toLowerCase().startsWith("utm_") || TRACKING_PARAMETERS.has(name.toLowerCase())) {
      url.searchParams.delete(name);
    }
  }
  return url.toString();
}

function youtubeId(url: URL) {
  if (url.hostname === "youtu.be") return url.pathname.split("/").filter(Boolean)[0];
  if (url.pathname === "/watch") return url.searchParams.get("v") ?? undefined;
  return url.pathname.match(/^\/(?:shorts|embed)\/([A-Za-z0-9_-]+)/)?.[1];
}

function pathId(url: URL, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const value = url.pathname.match(pattern)?.[1];
    if (value) return value;
  }
  return undefined;
}

function fallbackUrlId(value: string) {
  return `url-${createHash("sha256").update(value).digest("hex").slice(0, 24)}`;
}

export function parseAnimalSourceUrl(sourceUrl: string): ParsedAnimalSourceUrl {
  let url: URL;
  try {
    url = new URL(sourceUrl.trim());
  } catch {
    throw new Error("请输入有效链接");
  }
  if (url.protocol !== "https:") throw new Error("来源链接必须使用 HTTPS");
  const hostname = url.hostname.toLowerCase();
  const platform = platformForHost(hostname);
  if (!platform) throw new Error("暂不支持这个视频来源，只接受 YouTube、TikTok、抖音和小红书");

  url.hostname = hostname;
  const canonicalUrl = normalizedUrl(url);
  let externalId: string | undefined;
  if (platform === "youtube") {
    externalId = youtubeId(url);
  } else if (platform === "tiktok") {
    externalId = pathId(url, [/\/(?:@[^/]+\/)?video\/([A-Za-z0-9_-]+)/]);
  } else if (platform === "douyin") {
    externalId = pathId(url, [/\/video\/([A-Za-z0-9_-]+)/]);
  } else {
    externalId = pathId(url, [/\/(?:explore|discovery\/item)\/([A-Za-z0-9_-]+)/]);
  }

  if (!externalId && SHORT_LINK_HOSTS.has(hostname)) {
    externalId = fallbackUrlId(canonicalUrl);
  }
  if (!externalId) throw new Error("来源链接缺少可识别的视频 ID");
  return { platform, externalId, normalizedUrl: canonicalUrl };
}

export function normalizeAnimalCreatorPageUrl(
  platform: AnimalSourcePlatform,
  sourceUrl: string,
) {
  let url: URL;
  try {
    url = new URL(sourceUrl.trim());
  } catch {
    throw new Error("创作者页面必须是有效链接");
  }
  if (url.protocol !== "https:") throw new Error("创作者页面必须使用 HTTPS");
  const hostname = url.hostname.toLowerCase();
  if (platformForHost(hostname) !== platform || SHORT_LINK_HOSTS.has(hostname)) {
    throw new Error("创作者页面必须属于所选平台的标准域名");
  }
  const isCreatorPage = platform === "tiktok"
    ? /^\/@[^/]+\/?$/.test(url.pathname)
    : platform === "douyin"
      ? /^\/user\/[^/]+\/?$/.test(url.pathname)
      : /^\/user\/profile\/[^/]+\/?$/.test(url.pathname);
  if (!isCreatorPage) {
    throw new Error("创作者页面必须是该平台的作者主页，不能使用视频或跳转链接");
  }
  url.hostname = hostname;
  return normalizedUrl(url);
}

export function isAnimalShortSourceUrl(sourceUrl: string) {
  try {
    return SHORT_LINK_HOSTS.has(new URL(sourceUrl).hostname.toLowerCase());
  } catch {
    return false;
  }
}
