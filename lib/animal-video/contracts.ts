import { normalizeAnimalCreatorPageUrl, parseAnimalSourceUrl } from "./source-url";
import type { AnimalDiscoveryKind, AnimalRightsBasis, AnimalSourcePlatform } from "./types";

const RIGHTS = new Set<AnimalRightsBasis>(["owned", "authorized", "licensed", "unknown"]);
const DISCOVERY_PLATFORMS = new Set<AnimalSourcePlatform>(["youtube", "tiktok", "douyin", "xiaohongshu"]);
const BROWSER_DISCOVERY_PLATFORMS = new Set<Exclude<AnimalSourcePlatform, "youtube">>(["tiktok", "douyin", "xiaohongshu"]);

function objectPayload(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("请求内容必须是 JSON 对象");
  }
  return value as Record<string, unknown>;
}

function requiredString(payload: Record<string, unknown>, key: string, label: string) {
  const value = payload[key];
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label}不能为空`);
  return value.trim();
}

function optionalString(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new Error(`${key} 必须是文本`);
  return value.trim() || undefined;
}

export function parseAnimalImportPayload(value: unknown) {
  const payload = objectPayload(value);
  const sourceUrl = requiredString(payload, "sourceUrl", "来源链接");
  parseAnimalSourceUrl(sourceUrl);
  const rightsBasis = payload.rightsBasis;
  if (typeof rightsBasis !== "string" || !RIGHTS.has(rightsBasis as AnimalRightsBasis)) {
    throw new Error("素材权利依据无效");
  }
  return {
    sourceUrl,
    title: requiredString(payload, "title", "素材标题"),
    creatorName: requiredString(payload, "creatorName", "原作者"),
    creatorHandle: optionalString(payload, "creatorHandle"),
    rightsBasis: rightsBasis as AnimalRightsBasis,
    rightsNote: optionalString(payload, "rightsNote") ?? "",
  };
}

export function parseAnimalProjectPayload(value: unknown) {
  const payload = objectPayload(value);
  const items = payload.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 5) {
    throw new Error("剪辑项目必须包含一到五段素材");
  }
  return {
    title: requiredString(payload, "title", "剪辑项目标题"),
    items: items.map((item, index) => {
      const row = objectPayload(item);
      const inSeconds = row.inSeconds;
      const outSeconds = row.outSeconds;
      if (
        typeof inSeconds !== "number"
        || typeof outSeconds !== "number"
        || !Number.isFinite(inSeconds)
        || !Number.isFinite(outSeconds)
      ) {
        throw new Error(`第 ${index + 1} 段入点和出点必须是有效数字`);
      }
      return {
        candidateId: requiredString(row, "candidateId", `第 ${index + 1} 段候选 ID`),
        inSeconds,
        outSeconds,
      };
    }),
  };
}

export function parseAnimalReviewPayload(value: unknown) {
  const payload = objectPayload(value);
  if (payload.action !== "approve" && payload.action !== "reject") {
    throw new Error("审核动作无效");
  }
  return { action: payload.action as "approve" | "reject" };
}

export function parseAnimalRightsPayload(value: unknown) {
  const payload = objectPayload(value);
  const rightsBasis = payload.rightsBasis;
  if (typeof rightsBasis !== "string" || !RIGHTS.has(rightsBasis as AnimalRightsBasis) || rightsBasis === "unknown") {
    throw new Error("素材权利依据无效");
  }
  return {
    rightsBasis: rightsBasis as Exclude<AnimalRightsBasis, "unknown">,
    rightsNote: requiredString(payload, "rightsNote", "授权或许可说明"),
  };
}

export function parseAnimalDiscoverySourcePayload(value: unknown) {
  const payload = objectPayload(value);
  const platform = payload.platform;
  if (typeof platform !== "string" || !DISCOVERY_PLATFORMS.has(platform as AnimalSourcePlatform)) {
    throw new Error("发现平台无效");
  }
  const kind = payload.kind;
  if (kind !== "keyword" && kind !== "creator" && kind !== "recommendation") throw new Error("发现类型无效");
  if (kind === "recommendation" && platform !== "tiktok") throw new Error("推荐流发现目前只支持 TikTok");
  const intervalMinutes = payload.intervalMinutes;
  if (typeof intervalMinutes !== "number" || !Number.isInteger(intervalMinutes) || intervalMinutes < 15 || intervalMinutes > 1440) {
    throw new Error("扫描间隔必须在 15 到 1440 分钟之间");
  }
  const maxResults = payload.maxResults;
  if (typeof maxResults !== "number" || !Number.isInteger(maxResults) || maxResults < 1 || maxResults > 20) {
    throw new Error("单次结果数必须在 1 到 20 之间");
  }
  const minimumPopularity = payload.minimumPopularity ?? 0;
  if (typeof minimumPopularity !== "number" || !Number.isInteger(minimumPopularity) || minimumPopularity < 0 || minimumPopularity > 1_000_000_000) {
    throw new Error("最低热度必须是 0 到 1000000000 的整数");
  }
  const queryOrUrl = requiredString(payload, "queryOrUrl", "关键词或创作者页面");
  if (queryOrUrl.length > 240) throw new Error("关键词或创作者页面不能超过 240 个字符");
  return {
    platform: platform as AnimalSourcePlatform,
    kind: kind as AnimalDiscoveryKind,
    queryOrUrl: kind === "creator" && platform !== "youtube"
      ? normalizeAnimalCreatorPageUrl(platform as AnimalSourcePlatform, queryOrUrl)
      : queryOrUrl,
    intervalMinutes,
    maxResults,
    minimumPopularity,
  };
}

export function parseAnimalDiscoveryLoginPayload(value: unknown) {
  const payload = objectPayload(value);
  const platform = payload.platform;
  if (typeof platform !== "string" || !BROWSER_DISCOVERY_PLATFORMS.has(platform as Exclude<AnimalSourcePlatform, "youtube">)) {
    throw new Error("登录浏览器只支持 TikTok、抖音和小红书");
  }
  return { platform: platform as Exclude<AnimalSourcePlatform, "youtube"> };
}

export function animalApiError(error: unknown, fallbackStatus = 400) {
  const message = error instanceof Error ? error.message : String(error);
  if (/不存在/.test(message)) return { status: 404, message };
  if (/不能为空|无效|一到五段|有效数字|有效链接|HTTPS|暂不支持|视频 ID|扫描间隔|单次结果数|登录浏览器|不能超过/.test(message)) {
    return { status: 400, message };
  }
  if (/审核通过|权利依据|当前状态|不能|只有|重复/.test(message)) {
    return { status: 409, message };
  }
  return { status: fallbackStatus, message };
}
