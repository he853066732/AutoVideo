import { readFileSync } from "node:fs";

import {
  classifyAnimalFeedByGemini,
  evidenceMimeType,
  isVisionClassificationEligible,
  localEvidencePath,
  parseVisionClassification,
  type GeminiEvidenceClassification,
} from "./gemini-vision";
import type { AnimalEvidenceFrame } from "./types";
import type { DiscoveryResult, DiscoveredAnimalVideo } from "./discovery/types";

export interface LocalVisionDependencies {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  fetch?: typeof globalThis.fetch;
  readFile?: (filePath: string) => Buffer;
}

export interface ConfiguredVisionDependencies {
  provider?: string;
  geminiFilter?: (result: DiscoveryResult) => Promise<DiscoveryResult>;
  localFilter?: (result: DiscoveryResult) => Promise<DiscoveryResult>;
}

function localChatEndpoint(baseUrl: string) {
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("本地视觉服务地址必须是 HTTP(S) 地址");
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error("本地视觉服务地址只能指向本机回环地址");
  }
  return `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
}

function localModelText(response: unknown) {
  const row = response as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = row.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("本地视觉模型未返回 JSON 内容");
  return content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
}

export async function classifyLocalEvidenceFrames(
  input: { title: string; frames: AnimalEvidenceFrame[] },
  dependencies: LocalVisionDependencies = {},
): Promise<GeminiEvidenceClassification> {
  if (input.frames.length < 1 || input.frames.length > 3) throw new Error("本地模型分类需要一到三帧证据图像");
  const baseUrl = dependencies.baseUrl ?? process.env.LOCAL_VISION_BASE_URL?.trim() ?? "http://127.0.0.1:1234/v1";
  const readFile = dependencies.readFile ?? readFileSync;
  const content = [
    {
      type: "text",
      text: "Classify these frames from one short video. Return one compact JSON object only: usable(boolean), majorCategory(animal|person|nature|food|vehicle|indoor|animation|news_politics|advertising|other), minorCategory(lowercase English), tags(max 8 lowercase English strings), riskTags(politics|news|advertising|violence|danger|sexual|hateful), confidence(0..1), reason(max 20 English words). Mark usable false for political or news content, advertising, violence, dangerous acts, sexual content, hateful content, or uncertainty. Video title: " + input.title.slice(0, 300),
    },
    ...input.frames.map((frame) => {
      const filePath = localEvidencePath(frame.path);
      return { type: "image_url", image_url: { url: `data:${evidenceMimeType(filePath)};base64,${readFile(filePath).toString("base64")}` } };
    }),
  ];
  const response = await (dependencies.fetch ?? globalThis.fetch)(localChatEndpoint(baseUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(dependencies.apiKey ?? process.env.LOCAL_VISION_API_KEY?.trim()
        ? { authorization: `Bearer ${dependencies.apiKey ?? process.env.LOCAL_VISION_API_KEY?.trim()}` }
        : {}),
    },
    body: JSON.stringify({
      model: dependencies.model ?? process.env.LOCAL_VISION_MODEL?.trim() ?? "qwen2.5-vl-7b-q4",
      messages: [{ role: "user", content }],
      temperature: 0.1,
      max_tokens: 192,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`本地视觉模型请求失败：${response.status}`);
  return parseVisionClassification(JSON.parse(localModelText(await response.json())));
}

export async function classifyAnimalFeedByLocalVision(result: DiscoveryResult): Promise<DiscoveryResult> {
  const items: DiscoveredAnimalVideo[] = [];
  for (const item of result.items) {
    if (item.discoveryMethod !== "feed" || !item.evidenceFrames?.length) continue;
    const classification = await classifyLocalEvidenceFrames({ title: item.title, frames: item.evidenceFrames });
    if (!isVisionClassificationEligible(classification)) continue;
    items.push({ ...item, discoveryScore: Math.round(classification.confidence * 100), visualLabels: classification.labels });
  }
  return { ...result, items };
}

export async function classifyAnimalFeedByConfiguredVision(
  result: DiscoveryResult,
  dependencies: ConfiguredVisionDependencies = {},
): Promise<DiscoveryResult> {
  const provider = (dependencies.provider ?? process.env.ANIMAL_VISION_PROVIDER?.trim() ?? "gemini").toLowerCase();
  if (provider === "gemini") return (dependencies.geminiFilter ?? classifyAnimalFeedByGemini)(result);
  if (provider === "local") return (dependencies.localFilter ?? classifyAnimalFeedByLocalVision)(result);
  throw new Error("ANIMAL_VISION_PROVIDER 只能设为 gemini 或 local");
}
