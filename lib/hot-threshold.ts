import type { CandidateInput } from "./types";

export const DEFAULT_PTT_MIN_HOT_SCORE = 65;
export const DEFAULT_PTT_MIN_COMMENTS = 10;
export const DEFAULT_PTT_MIN_FORUM_HEAT = 10;

export function parsePttMinimumHotScore(value: string | undefined) {
  if (!value?.trim()) return DEFAULT_PTT_MIN_HOT_SCORE;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_PTT_MIN_HOT_SCORE;
  return Math.min(99, Math.max(0, Math.round(parsed)));
}

export function getPttMinimumHotScore() {
  return parsePttMinimumHotScore(process.env.PTT_MIN_HOT_SCORE);
}

export function parsePttMinimumComments(value: string | undefined) {
  if (!value?.trim()) return DEFAULT_PTT_MIN_COMMENTS;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_PTT_MIN_COMMENTS;
  return Math.min(100, Math.max(0, Math.round(parsed)));
}

export function getPttMinimumComments() {
  return parsePttMinimumComments(process.env.PTT_MIN_COMMENTS);
}

export function parsePttMinimumForumHeat(value: string | undefined) {
  if (!value?.trim()) return DEFAULT_PTT_MIN_FORUM_HEAT;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_PTT_MIN_FORUM_HEAT;
  return Math.min(100, Math.max(0, Math.round(parsed)));
}

export function getPttMinimumForumHeat() {
  return parsePttMinimumForumHeat(process.env.PTT_MIN_FORUM_HEAT);
}

export function passesPttMinimumHotScore(
  candidate: Pick<CandidateInput, "platform" | "score" | "metrics">,
  minimumHotScore = getPttMinimumHotScore(),
) {
  if (candidate.platform !== "ptt" || minimumHotScore === 0) return true;
  const storedHotScore = candidate.metrics.hotScore;
  const originalHotScore =
    typeof storedHotScore === "number" && Number.isFinite(storedHotScore)
      ? storedHotScore
      : candidate.score;
  return originalHotScore >= minimumHotScore;
}

export function passesPttMinimumActivity(
  candidate: Pick<CandidateInput, "platform" | "score" | "metrics" | "replies">,
  minimumHotScore = getPttMinimumHotScore(),
  minimumComments = getPttMinimumComments(),
) {
  if (candidate.platform !== "ptt") return true;
  return passesPttMinimumHotScore(candidate, minimumHotScore)
    && (minimumComments === 0 || candidate.replies.length >= minimumComments);
}
