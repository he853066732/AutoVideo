import type { AnimalDiscoveryRun, AnimalDiscoverySource } from "../types";
import {
  claimNextAnimalDiscoverySource,
  finishAnimalDiscoveryRun,
  getAnimalDiscoverySource,
  importDiscoveredAnimalCandidates,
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
  const source = getAnimalDiscoverySource(sourceId);
  if (!source) throw new Error("自动发现来源不存在");
  const now = dependencies.now?.() ?? new Date();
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
    });
    return { ...finished, candidateIds: imported.candidateIds };
  } catch (error) {
    const actionRequired = error instanceof DiscoveryActionRequiredError;
    const message = errorMessage(error);
    const finished = finishAnimalDiscoveryRun(runId, {
      status: actionRequired ? "paused" : "failed",
      discoveredCount: 0,
      insertedCount: 0,
      duplicateCount: 0,
      lastError: message,
      nextRunAt: futureIso(now, actionRequired ? 24 * 60 * 60 * 1_000 : 15 * 60 * 1_000),
    });
    return { ...finished, candidateIds: [] };
  }
}

export async function runNextAnimalDiscovery(dependencies: AnimalDiscoveryWorkerDependencies = {}) {
  const source = claimNextAnimalDiscoverySource((dependencies.now?.() ?? new Date()).toISOString());
  return source ? runAnimalDiscoverySource(source.id, dependencies) : undefined;
}
