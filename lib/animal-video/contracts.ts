import { parseAnimalSourceUrl } from "./source-url";
import type { AnimalRightsBasis } from "./types";

const RIGHTS = new Set<AnimalRightsBasis>(["owned", "authorized", "licensed", "unknown"]);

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

export function animalApiError(error: unknown, fallbackStatus = 400) {
  const message = error instanceof Error ? error.message : String(error);
  if (/不存在/.test(message)) return { status: 404, message };
  if (/不能为空|无效|一到五段|有效数字|有效链接|HTTPS|暂不支持|视频 ID/.test(message)) {
    return { status: 400, message };
  }
  if (/审核通过|权利依据|当前状态|不能|只有|重复/.test(message)) {
    return { status: 409, message };
  }
  return { status: fallbackStatus, message };
}
