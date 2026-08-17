import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { calculateHotScore } from "./scoring";
import type { EngagementMetrics, Topic } from "./types";

const DEFAULT_WEIGHT = 0.45;
const FALLBACK_KEYWORDS = ["中国", "中國", "大陆", "大陸", "内地", "內地"];

export interface MainlandRelevanceConfig {
  keywords: string[];
  weight: number;
}

export function parseMainlandKeywords(source: string) {
  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const rawLine of source.split(/\r?\n/)) {
    const keyword = rawLine.trim();
    const normalized = keyword.toLocaleLowerCase("zh-CN");
    if (!keyword || keyword.startsWith("#") || seen.has(normalized)) continue;
    seen.add(normalized);
    keywords.push(keyword);
  }
  return keywords;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function matchingKeywordCount(text: string, keywords: string[]) {
  const normalizedText = text.toLocaleLowerCase("zh-CN");
  return keywords.filter((keyword) => normalizedText.includes(keyword.toLocaleLowerCase("zh-CN"))).length;
}

export function calculateMainlandRelevance(
  input: { title: string; body: string },
  keywords: string[],
) {
  const titleMatches = matchingKeywordCount(input.title, keywords);
  const bodyMatches = matchingKeywordCount(input.body, keywords);
  const titleScore = titleMatches > 0 ? Math.min(60, 45 + (titleMatches - 1) * 15) : 0;
  const bodyScore = Math.min(40, bodyMatches * 10);
  return Math.min(100, titleScore + bodyScore);
}

export function combineHotAndMainlandScore(
  hotScore: number,
  mainlandRelevance: number,
  weight = DEFAULT_WEIGHT,
) {
  const normalizedHotScore = clamp(hotScore, 0, 99);
  const normalizedRelevance = clamp(mainlandRelevance, 0, 100);
  const normalizedWeight = clamp(weight, 0, 1);
  return Math.round(
    normalizedHotScore
      + (99 - normalizedHotScore) * (normalizedRelevance / 100) * normalizedWeight,
  );
}

export function loadMainlandRelevanceConfig(options?: {
  keywordsPath?: string;
  weight?: number;
}): MainlandRelevanceConfig {
  const configuredPath = options?.keywordsPath?.trim()
    || process.env.MAINLAND_RELEVANCE_KEYWORDS_PATH?.trim()
    || path.join(process.cwd(), "config", "mainland-relevance-keywords.txt");
  const keywords = existsSync(/* turbopackIgnore: true */ configuredPath)
    ? parseMainlandKeywords(readFileSync(/* turbopackIgnore: true */ configuredPath, "utf8"))
    : FALLBACK_KEYWORDS;
  const environmentWeight = Number(process.env.MAINLAND_RELEVANCE_WEIGHT);
  const weight = Number.isFinite(options?.weight)
    ? clamp(options!.weight!, 0, 1)
    : Number.isFinite(environmentWeight)
      ? clamp(environmentWeight, 0, 1)
      : DEFAULT_WEIGHT;
  return { keywords, weight };
}

interface WeightedScoreInput {
  metrics: EngagementMetrics;
  ageMinutes: number;
  accountWeight?: number;
  topic: Topic;
  title: string;
  body: string;
  keywords: string[];
  weight?: number;
}

function calculateWeightedScore(
  input: WeightedScoreInput,
  scoreCalculator: typeof calculateHotScore,
) {
  const hotScore = scoreCalculator({
    metrics: input.metrics,
    ageMinutes: input.ageMinutes,
    accountWeight: input.accountWeight,
    topic: input.topic,
  });
  const mainlandRelevance = calculateMainlandRelevance(
    { title: input.title, body: input.body },
    input.keywords,
  );
  return {
    hotScore,
    mainlandRelevance,
    score: combineHotAndMainlandScore(hotScore, mainlandRelevance, input.weight),
  };
}

export function calculateMainlandWeightedScore(input: WeightedScoreInput) {
  return calculateWeightedScore(input, calculateHotScore);
}
