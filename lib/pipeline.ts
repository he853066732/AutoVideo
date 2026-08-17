import { fetchPttCandidates } from "./adapters/ptt";
import { fetchXCandidates } from "./adapters/x";
import {
  getCandidateBySourceKey,
  insertCandidate,
  listProcessedPttExternalIds,
  setAppState,
} from "./database";
import { moderateContent } from "./scoring";
import type { CandidateInput } from "./types";
import { enabledContentSources, isContentSourceEnabled } from "./source-policy";
import {
  getPttMinimumComments,
  getPttMinimumForumHeat,
  getPttMinimumHotScore,
  passesPttMinimumActivity,
} from "./hot-threshold";

export { enabledContentSources, isContentSourceEnabled } from "./source-policy";

export interface ScanResult {
  discovered: number;
  inserted: number;
  eligibleCandidateIds: string[];
  blocked: number;
  errors: string[];
}

export async function runScan(sources: Array<"x" | "ptt"> = enabledContentSources()): Promise<ScanResult> {
  const candidates: CandidateInput[] = [];
  const errors: string[] = [];
  const activeSources = sources.filter(isContentSourceEnabled);

  if (activeSources.includes("x")) {
    if (process.env.X_BEARER_TOKEN) {
      try {
        candidates.push(...(await fetchXCandidates()));
      } catch (error) {
        errors.push(`X：${error instanceof Error ? error.message : "未知错误"}`);
      }
    } else {
      errors.push("X：未配置 X_BEARER_TOKEN，保留演示数据");
    }
  }
  if (activeSources.includes("ptt")) {
    try {
      candidates.push(...(await fetchPttCandidates({
        excludedExternalIds: listProcessedPttExternalIds(),
        minimumForumHeat: getPttMinimumForumHeat(),
      })));
    } catch (error) {
      errors.push(`PTT：${error instanceof Error ? error.message : "未知错误"}`);
    }
  }

  let inserted = 0;
  const eligibleCandidateIds: string[] = [];
  let blocked = 0;
  const minimumHotScore = getPttMinimumHotScore();
  const minimumComments = getPttMinimumComments();
  for (const candidate of candidates) {
    candidate.replies = candidate.replies
      .filter((reply) => moderateContent(reply.originalText).riskLevel === "low")
      .slice(0, 100);
    if (!passesPttMinimumActivity(candidate, minimumHotScore, minimumComments)) {
      blocked += 1;
      continue;
    }
    const moderation = moderateContent(
      `${candidate.title}\n${candidate.originalText}\n${candidate.translatedText}`,
    );
    candidate.riskLevel = moderation.riskLevel;
    candidate.riskReasons = moderation.reasons;
    if (!moderation.passed) {
      blocked += 1;
      continue;
    }
    if (insertCandidate(candidate)) {
      inserted += 1;
    }
    const stored = getCandidateBySourceKey(candidate.platform, candidate.externalId);
    if (stored) eligibleCandidateIds.push(stored.id);
  }
  setAppState("last_scan_at", new Date().toISOString());
  return { discovered: candidates.length, inserted, eligibleCandidateIds, blocked, errors };
}
