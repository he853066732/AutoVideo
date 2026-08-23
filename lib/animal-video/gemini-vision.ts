import { readFileSync } from "node:fs";
import path from "node:path";

import type { AnimalEvidenceFrame } from "./types";
import type { DiscoveryResult, DiscoveredAnimalVideo } from "./discovery/types";

const GEMINI_CATEGORIES = new Set([
  "animal", "person", "nature", "food", "vehicle", "indoor", "animation", "news_politics", "advertising", "other",
]);
const GEMINI_RISK_TAGS = new Set(["politics", "news", "advertising", "violence", "danger", "sexual", "hateful"]);
const CATEGORY_LABELS: Record<string, string> = {
  animal: "动物", person: "人物", nature: "自然", food: "食物", vehicle: "交通工具", indoor: "室内",
  animation: "动画", news_politics: "新闻政治", advertising: "广告", other: "其他",
};
const TAG_LABELS: Record<string, string> = {
  cat: "猫", dog: "狗", bird: "鸟", rabbit: "兔", playful: "玩耍", indoor: "室内", outdoor: "户外",
  wildlife: "野生动物", pet: "宠物", close_up: "特写", cute: "可爱",
};
const RISK_LABELS: Record<string, string> = {
  politics: "政治", news: "新闻", advertising: "广告", violence: "暴力", danger: "危险", sexual: "色情", hateful: "仇恨", unknown: "未知风险",
};

export interface GeminiEvidenceClassification {
  usable: boolean;
  majorCategory: string;
  minorCategory: string;
  tags: string[];
  riskTags: string[];
  confidence: number;
  reason: string;
  labels: string[];
}

export interface GeminiVisionDependencies {
  apiKey?: string;
  model?: string;
  fetch?: typeof globalThis.fetch;
  readFile?: (filePath: string) => Buffer;
}

export interface GeminiFeedFilterDependencies {
  classify?: (input: Pick<DiscoveredAnimalVideo, "title" | "evidenceFrames">) => Promise<GeminiEvidenceClassification>;
}

export function localEvidencePath(sourcePath: string) {
  const prefix = "/generated/animal/feed-evidence/";
  if (!sourcePath.startsWith(prefix)) throw new Error("Gemini 只接受本地推荐流证据帧");
  const root = path.resolve(process.cwd(), "public", "generated", "animal", "feed-evidence");
  const resolved = path.resolve(root, sourcePath.slice(prefix.length));
  const relative = path.relative(root, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("推荐流证据帧路径无效");
  }
  return resolved;
}

export function evidenceMimeType(filePath: string) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".png") return "image/png";
  if (extension === ".webp") return "image/webp";
  return "image/jpeg";
}

function requiredString(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`视觉模型未返回有效${label}`);
  return value.trim();
}

function stringList(value: unknown, label: string) {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`视觉模型未返回有效${label}`);
  }
  return [...new Set(value.map((item) => item.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
}

function labelsFor(classification: Omit<GeminiEvidenceClassification, "labels">) {
  return [
    `大类:${CATEGORY_LABELS[classification.majorCategory] ?? "其他"}`,
    `小类:${TAG_LABELS[classification.minorCategory] ?? classification.minorCategory}`,
    ...[...classification.tags].sort().map((tag) => TAG_LABELS[tag] ?? tag),
    ...[...classification.riskTags].sort().map((risk) => `风险:${RISK_LABELS[risk] ?? "未知风险"}`),
  ].filter((label, index, labels) => labels.indexOf(label) === index);
}

export function parseVisionClassification(value: unknown): GeminiEvidenceClassification {
  const normalized = Array.isArray(value) && value.length === 1 ? value[0] : value;
  if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) throw new Error("视觉模型返回的分类不是 JSON 对象");
  const row = normalized as Record<string, unknown>;
  const majorCategory = requiredString(row.majorCategory, "大类").toLowerCase();
  if (!GEMINI_CATEGORIES.has(majorCategory)) throw new Error("视觉模型返回了不支持的大类");
  const minorCategory = requiredString(row.minorCategory, "小类").toLowerCase();
  const riskTags = stringList(row.riskTags, "风险标签").map((tag) => GEMINI_RISK_TAGS.has(tag) ? tag : "unknown");
  const confidence = Number(row.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new Error("视觉模型未返回有效置信度");
  const classification = {
    usable: row.usable === true,
    majorCategory,
    minorCategory,
    tags: stringList(row.tags, "标签"),
    riskTags: [...new Set(riskTags)],
    confidence,
    reason: requiredString(row.reason, "理由"),
  };
  return { ...classification, labels: labelsFor(classification) };
}

function geminiText(response: unknown) {
  const row = response as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> };
  const text = row.candidates?.[0]?.content?.parts?.find((part) => typeof part.text === "string")?.text;
  return requiredString(text, "JSON 内容");
}

export async function classifyGeminiEvidenceFrames(
  input: { title: string; frames: AnimalEvidenceFrame[] },
  dependencies: GeminiVisionDependencies = {},
): Promise<GeminiEvidenceClassification> {
  if (input.frames.length < 1 || input.frames.length > 3) throw new Error("Gemini 分类需要一到三帧证据图像");
  const apiKey = dependencies.apiKey ?? process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("Gemini 图像分类未配置：请设置 GEMINI_API_KEY");
  const readFile = dependencies.readFile ?? readFileSync;
  const parts = [
    {
      text: "Classify these frames from one short video. Return JSON only: usable(boolean), majorCategory(animal|person|nature|food|vehicle|indoor|animation|news_politics|advertising|other), minorCategory(lowercase English), tags(string[] lowercase English), riskTags(politics|news|advertising|violence|danger|sexual|hateful), confidence(0..1), reason(string). Mark usable false for political or news content, advertising, violence, dangerous acts, sexual content, hateful content, or uncertainty. Video title: " + input.title.slice(0, 300),
    },
    ...input.frames.map((frame) => {
      const filePath = localEvidencePath(frame.path);
      return { inline_data: { mime_type: evidenceMimeType(filePath), data: readFile(filePath).toString("base64") } };
    }),
  ];
  const model = dependencies.model ?? process.env.GEMINI_VISION_MODEL?.trim() ?? "gemini-2.5-flash-lite";
  const response = await (dependencies.fetch ?? globalThis.fetch)(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 300 },
      }),
      signal: AbortSignal.timeout(45_000),
    },
  );
  if (!response.ok) throw new Error(`Gemini 图像分类请求失败：${response.status}`);
  return parseVisionClassification(JSON.parse(geminiText(await response.json())));
}

export function isVisionClassificationEligible(classification: GeminiEvidenceClassification) {
  return classification.riskTags.length === 0;
}

export async function classifyAnimalFeedByGemini(
  result: DiscoveryResult,
  dependencies: GeminiFeedFilterDependencies = {},
): Promise<DiscoveryResult> {
  const classify = dependencies.classify ?? ((item: Pick<DiscoveredAnimalVideo, "title" | "evidenceFrames">) => {
    if (!item.evidenceFrames) throw new Error("推荐流视频缺少证据帧");
    return classifyGeminiEvidenceFrames({ title: item.title, frames: item.evidenceFrames });
  });
  const items: DiscoveredAnimalVideo[] = [];
  for (const item of result.items) {
    if (item.discoveryMethod !== "feed" || !item.evidenceFrames?.length) continue;
    const classification = await classify(item);
    if (!isVisionClassificationEligible(classification)) continue;
    items.push({ ...item, discoveryScore: Math.round(classification.confidence * 100), visualLabels: classification.labels });
  }
  return { ...result, items };
}
