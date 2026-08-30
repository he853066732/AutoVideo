import type { AnimalRightsBasis } from "./types";
import { parseAutoLikeCategories } from "./auto-like";

const RIGHTS = new Set<AnimalRightsBasis>(["owned", "authorized", "licensed"]);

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

export function parseAnimalReviewPayload(value: unknown) {
  const payload = objectPayload(value);
  if (payload.action !== "approve" && payload.action !== "reject") throw new Error("审核动作无效");
  return { action: payload.action as "approve" | "reject" };
}

export function parseAnimalRightsPayload(value: unknown) {
  const payload = objectPayload(value);
  const rightsBasis = payload.rightsBasis;
  if (typeof rightsBasis !== "string" || !RIGHTS.has(rightsBasis as AnimalRightsBasis)) {
    throw new Error("素材权利依据无效");
  }
  return {
    rightsBasis: rightsBasis as Exclude<AnimalRightsBasis, "unknown">,
    rightsNote: requiredString(payload, "rightsNote", "授权或许可说明"),
  };
}

export function parseAnimalDiscoverySourcePayload(value: unknown) {
  const payload = objectPayload(value);
  if (payload.platform !== "tiktok" || payload.kind !== "recommendation") {
    throw new Error("当前只支持 TikTok 推荐流来源");
  }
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
  return { platform: "tiktok" as const, kind: "recommendation" as const, queryOrUrl: "for-you", intervalMinutes, maxResults, minimumPopularity, autoLikeCategories: parseAutoLikeCategories(payload.autoLikeCategories) };
}

export function animalApiError(error: unknown, fallbackStatus = 400) {
  const message = error instanceof Error ? error.message : String(error);
  if (/不存在/.test(message)) return { status: 404, message };
  if (/不能为空|无效|有效|HTTPS|视频 ID|扫描间隔|单次结果数|只支持|不能超过/.test(message)) return { status: 400, message };
  if (/审核通过|权利依据|当前状态|不能|只有|重复|不足/.test(message)) return { status: 409, message };
  return { status: fallbackStatus, message };
}
