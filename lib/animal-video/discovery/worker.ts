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
import { classifyAnimalFeedByConfiguredVision, configuredVisionMetadata } from "../local-vision";
import { readAuthorizedTikTokFeed } from "./tiktok-feed";
import { likeCurrentTikTokVideo } from "./tiktok-like";
import { matchesAutoLikeCategories } from "../auto-like";
import { DiscoveryActionRequiredError, type DiscoveryResult } from "./types";
import { createBrowseLog, updateBrowseLog, safeLogError, linkBrowseLogCandidate } from "../browse-log";

export interface AnimalDiscoveryWorkerDependencies {
  discover?: (source: AnimalDiscoverySource) => Promise<DiscoveryResult>;
  feedVisionFilter?: (result: DiscoveryResult) => Promise<DiscoveryResult>;
  now?: () => Date;
}

export async function discoverTikTokFeed(
  source: AnimalDiscoverySource,
  filter: (result: DiscoveryResult) => Promise<DiscoveryResult>,
  dependencies: { read?: typeof readAuthorizedTikTokFeed; like?: typeof likeCurrentTikTokVideo; runId?: string; continuous?: boolean; signal?: AbortSignal; onClassified?: (items: DiscoveryResult["items"]) => Promise<void> } = {},
): Promise<DiscoveryResult> {
  if (source.platform !== "tiktok" || source.kind !== "recommendation") {
    throw new Error("当前只支持 TikTok 推荐流来源");
  }
  const items: DiscoveryResult["items"] = [];
  const warnings: string[] = [];
  const classificationWarnings: string[] = [];
  const seen = new Set<string>();
  const feed = await (dependencies.read ?? readAuthorizedTikTokFeed)({
    maxVideos: dependencies.continuous ? undefined : source.maxResults,
    minimumPopularity: source.minimumPopularity,
    signal: dependencies.signal,
    onVisit: async (visit) => createBrowseLog({ ...visit, sourceId: source.id, runId: dependencies.runId,
      description: visit.title, likeAction: "not_attempted" }).id,
    onObservation: async (item, page) => {
      const logId = item.browseLogId ?? createBrowseLog({ sourceId: source.id, runId: dependencies.runId,
        sourceUrl: item.sourceUrl, title: item.title, description: item.title, creatorName: item.creatorName,
        popularity: item.popularity, evidenceFrames: item.evidenceFrames, status: "observed", liked: item.liked, likeAction: "not_attempted" }).id;
      if (seen.has(item.sourceUrl)) {
        updateBrowseLog(logId, { status: "skipped", reason: "本轮已浏览过此视频，未重复识别或点赞" });
        return;
      }
      seen.add(item.sourceUrl);
      let result: DiscoveryResult;
      const startedAt = Date.now();
      try {
        result = await filter({ items: [{ ...item, discoveryMethod: "feed", thumbnailUrl: item.evidenceFrames[0]?.path }] });
      } catch (error) {
        updateBrowseLog(logId, { status: "failed", reason: safeLogError(errorMessage(error)), assessment: {
          ...configuredVisionMetadata(), sourceUrl: item.sourceUrl, status: "failed", durationMs: Date.now() - startedAt,
          error: safeLogError(errorMessage(error)),
        } });
        throw error;
      }
      const matched = result.items.find((classified) => classified.sourceUrl === item.sourceUrl);
      const assessment = result.assessments?.find((entry) => entry.sourceUrl === item.sourceUrl);
      updateBrowseLog(logId, { status: matched ? "matched" : "filtered", assessment,
        labels: matched?.visualLabels ?? assessment?.result?.labels,
        reason: matched ? "通过视觉筛选，进入候选入库流程" : assessment?.error ?? assessment?.result?.reason ?? result.warnings?.join("；") ?? "未通过视觉筛选" });
      if (!dependencies.continuous) items.push(...result.items);
      await dependencies.onClassified?.(result.items);
      classificationWarnings.push(...(result.warnings ?? []));
      if (!warnings.length && result.items.some((classified) => matchesAutoLikeCategories(classified.visualLabels, source.autoLikeCategories))) {
        try {
          const action = await (dependencies.like ?? likeCurrentTikTokVideo)(page, item.sourceUrl);
          updateBrowseLog(logId, { liked: true, likeAction: action });
        }
        catch (error) {
          updateBrowseLog(logId, { liked: undefined, likeAction: "failed", likeError: safeLogError(errorMessage(error)) });
          warnings.push(`${item.sourceUrl}: ${errorMessage(error)}`);
        }
      }
    },
  }).catch((error: unknown) => {
    if (!items.length) throw error;
    warnings.push(`本轮提前停止，已识别素材仍保留：${errorMessage(error)}`);
    return { viewedCount: seen.size, items: [], skipped: {} };
  });
  const skipped = Object.entries(feed.skipped).map(([reason, count]) => `${reason} ${count} 条`);
  const filteredCount = seen.size - items.length;
  if (!items.length) warnings.push(`本轮未收集到素材：浏览 ${feed.viewedCount} 条，送模型识别 ${seen.size} 条，模型过滤 ${filteredCount} 条${skipped.length ? `；${skipped.join("，")}` : ""}。最低点赞数为 ${source.minimumPopularity}`);
  return { items, warnings: [...warnings, ...classificationWarnings], viewedCount: feed.viewedCount };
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
    const filter = dependencies.feedVisionFilter ?? classifyAnimalFeedByConfiguredVision;
    const discovered = dependencies.discover ? await dependencies.discover(source) : await discoverTikTokFeed(source, filter, { runId });
    const visionResult = dependencies.discover ? await filter(discovered) : discovered;
    const result = { ...visionResult, items: visionResult.items.slice(0, source.maxResults) };
    const imported = importDiscoveredAnimalCandidates(sourceId, result.items);
    result.items.forEach((item, index) => {
      const candidateId = imported.candidateIds[index];
      if (candidateId) linkBrowseLogCandidate(runId, item.sourceUrl, candidateId);
    });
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
        status: "succeeded", viewedCount: discovered.viewedCount ?? discovered.items.length, matchedCount: result.items.length,
      });
    }
    const finished = finishAnimalDiscoveryRun(runId, {
      status: "succeeded",
      discoveredCount: result.items.length,
      insertedCount: imported.inserted,
      duplicateCount: imported.duplicates,
      nextCursor: result.nextCursor,
      lastError: result.warnings?.length ? result.warnings.join("；") : undefined,
      nextRunAt: futureIso(now, source.intervalMinutes * 60_000),
      finishedAt: (dependencies.now?.() ?? new Date()).toISOString(),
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
      finishedAt: (dependencies.now?.() ?? new Date()).toISOString(),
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
