import type { AnimalDiscoveryRun, AnimalDiscoverySource } from "../types";
import {
  claimAnimalDiscoverySource,
  finishAnimalDiscoveryRun,
  getAnimalDiscoverySource,
  importDiscoveredAnimalCandidates,
  listAnimalDiscoverySources,
  startAnimalDiscoveryRun,
} from "../repository";
import { discoverAnimalVideos } from "./index";
import { DiscoveryActionRequiredError, type DiscoveryResult } from "./types";

export interface AnimalDiscoveryWorkerDependencies {
  discover?: (source: AnimalDiscoverySource) => Promise<DiscoveryResult>;
  now?: () => Date;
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
  try {
    const result = await (dependencies.discover ?? discoverAnimalVideos)(source);
    const imported = importDiscoveredAnimalCandidates(sourceId, result.items);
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
