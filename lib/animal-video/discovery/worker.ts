import type { AnimalDiscoveryRun, AnimalDiscoverySource } from "../types";
import {
  claimAnimalDiscoverySource,
  createAnimalFeedSession,
  finishAnimalFeedSession,
  finishAnimalDiscoveryRun,
  getAnimalDiscoverySource,
  importDiscoveredAnimalCandidates,
  recordAnimalVideoObservation,
  listAnimalDiscoverySources,
  startAnimalDiscoveryRun,
} from "../repository";
import { classifyAnimalFeedByConfiguredVision } from "../local-vision";
import { readAuthorizedTikTokFeed } from "./tiktok-feed";
import { DiscoveryActionRequiredError, type DiscoveryResult } from "./types";

export interface AnimalDiscoveryWorkerDependencies {
  discover?: (source: AnimalDiscoverySource) => Promise<DiscoveryResult>;
  feedVisionFilter?: (result: DiscoveryResult) => Promise<DiscoveryResult>;
  now?: () => Date;
}

async function discoverTikTokFeed(source: AnimalDiscoverySource): Promise<DiscoveryResult> {
  if (source.platform !== "tiktok" || source.kind !== "recommendation") {
    throw new Error("当前只支持 TikTok 推荐流来源");
  }
  const feed = await readAuthorizedTikTokFeed({
    maxVideos: source.maxResults,
    minimumPopularity: source.minimumPopularity,
  });
  return {
    items: feed.items.map((item) => ({
      sourceUrl: item.sourceUrl,
      title: item.title,
      creatorName: item.creatorName,
      creatorHandle: item.creatorHandle,
      thumbnailUrl: item.evidenceFrames[0]?.path,
      discoveryMethod: "feed" as const,
      popularity: item.popularity,
      evidenceFrames: item.evidenceFrames,
    })),
  };
}

export interface CompletedAnimalDiscoveryRun extends AnimalDiscoveryRun {
  candidateIds: string[];
}

function futureIso(now: Date, milliseconds: number) {
  return new Date(now.getTime() + milliseconds).toISOString();
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function runAnimalDiscoverySource(
  sourceId: string,
  dependencies: AnimalDiscoveryWorkerDependencies = {},
): Promise<CompletedAnimalDiscoveryRun> {
  const now = dependencies.now?.() ?? new Date();
  const source = claimAnimalDiscoverySource(sourceId, now.toISOString());
  if (!source) {
    if (!getAnimalDiscoverySource(sourceId)) throw new Error("自动发现来源不存在");
    throw new Error("该平台已有自动发现任务正在运行");
  }
  const started = startAnimalDiscoveryRun(sourceId);
  const runId = String(started.id);
  const feedSession = source.platform === "tiktok" && source.kind === "recommendation"
    ? createAnimalFeedSession(sourceId)
    : undefined;
  try {
    const discovered = await (dependencies.discover ?? discoverTikTokFeed)(source);
    const visionResult = await (dependencies.feedVisionFilter ?? classifyAnimalFeedByConfiguredVision)(discovered);
    const result = { ...visionResult, items: visionResult.items.slice(0, source.maxResults) };
    const imported = importDiscoveredAnimalCandidates(sourceId, result.items);
    if (feedSession) {
      const candidateIdByUrl = new Map(result.items.map((item, index) => [item.sourceUrl, imported.candidateIds[index]]));
      for (const item of result.items) {
        if (!item.evidenceFrames || item.evidenceFrames.length !== 3) continue;
        recordAnimalVideoObservation({
          sessionId: feedSession.id,
          sourceUrl: item.sourceUrl,
          title: item.title,
          creatorName: item.creatorName,
          creatorHandle: item.creatorHandle,
          evidenceFrames: item.evidenceFrames,
          score: (item.discoveryScore ?? 0) / 100,
          labels: item.visualLabels ?? (item.discoveryScore ? ["视觉命中"] : []),
          status: "matched",
          candidateId: candidateIdByUrl.get(item.sourceUrl),
        });
      }
      finishAnimalFeedSession(feedSession.id, {
        status: "succeeded", viewedCount: discovered.items.length, matchedCount: result.items.length,
      });
    }
    const finished = finishAnimalDiscoveryRun(runId, {
      status: "succeeded",
      discoveredCount: result.items.length,
      insertedCount: imported.inserted,
      duplicateCount: imported.duplicates,
      nextCursor: result.nextCursor,
      nextRunAt: futureIso(now, source.intervalMinutes * 60_000),
      finishedAt: now.toISOString(),
    });
    return { ...finished, candidateIds: imported.candidateIds };
  } catch (error) {
    const actionRequired = error instanceof DiscoveryActionRequiredError || /\b429\b|rate limit|too many requests/i.test(errorMessage(error));
    const message = errorMessage(error);
    const exhaustedRetries = !actionRequired && source.failureCount >= 2;
    const status = actionRequired || exhaustedRetries ? "paused" : "failed";
    const retryMilliseconds = 15 * 60 * 1_000 * 2 ** source.failureCount;
    const finished = finishAnimalDiscoveryRun(runId, {
      status,
      discoveredCount: 0,
      insertedCount: 0,
      duplicateCount: 0,
      lastError: message,
      nextRunAt: futureIso(now, status === "paused" ? 24 * 60 * 60 * 1_000 : retryMilliseconds),
      finishedAt: now.toISOString(),
    });
    if (feedSession) {
      finishAnimalFeedSession(feedSession.id, { status, viewedCount: 0, matchedCount: 0, lastError: message });
    }
    return { ...finished, candidateIds: [] };
  }
}

export async function runNextAnimalDiscovery(dependencies: AnimalDiscoveryWorkerDependencies = {}) {
  const now = dependencies.now?.() ?? new Date();
  const source = listAnimalDiscoverySources().find((item) => (
    item.enabled
    && (item.status === "ready" || item.status === "failed")
    && Date.parse(item.nextRunAt) <= now.getTime()
  ));
  if (!source) return undefined;
  return runAnimalDiscoverySource(source.id, dependencies);
}
