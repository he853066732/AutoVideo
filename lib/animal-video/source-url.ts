import { createHash } from "node:crypto";

export interface ParsedAnimalSourceUrl {
  platform: "tiktok";
  externalId: string;
  normalizedUrl: string;
}

const TIKTOK_HOSTS = new Set([
  "tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com",
]);
const SHORT_HOSTS = new Set(["vm.tiktok.com", "vt.tiktok.com"]);

export function parseAnimalSourceUrl(sourceUrl: string): ParsedAnimalSourceUrl {
  let url: URL;
  try { url = new URL(sourceUrl.trim()); }
  catch { throw new Error("请输入有效 TikTok 链接"); }
  if (url.protocol !== "https:") throw new Error("TikTok 来源链接必须使用 HTTPS");
  const hostname = url.hostname.toLowerCase();
  if (!TIKTOK_HOSTS.has(hostname)) throw new Error("当前只接受 TikTok 视频链接");
  url.hostname = hostname;
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (name.toLowerCase().startsWith("utm_") || ["share_app_id", "timestamp"].includes(name)) {
      url.searchParams.delete(name);
    }
  }
  const normalizedUrl = url.toString();
  const pathId = url.pathname.match(/\/(?:@[^/]+\/)?video\/([A-Za-z0-9_-]+)/)?.[1];
  const externalId = pathId ?? (SHORT_HOSTS.has(hostname)
    ? `url-${createHash("sha256").update(normalizedUrl).digest("hex").slice(0, 24)}`
    : undefined);
  if (!externalId) throw new Error("TikTok 链接缺少可识别的视频 ID");
  return { platform: "tiktok", externalId, normalizedUrl };
}
