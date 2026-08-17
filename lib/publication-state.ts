import type { CandidateStatus, PublicationStatus } from "./types";

const completedStatuses = new Set<PublicationStatus>(["submitted", "published"]);

export function candidateDistributionStatus(
  publicationStatuses: PublicationStatus[],
): Extract<CandidateStatus, "publishing" | "published"> {
  if (
    publicationStatuses.length > 0 &&
    publicationStatuses.every((status) => completedStatuses.has(status))
  ) {
    return "published";
  }
  return "publishing";
}

export function postSubmitFailureStatus(
  currentStatus: PublicationStatus,
): Extract<PublicationStatus, "action_required" | "failed"> {
  return currentStatus === "submitting" || completedStatuses.has(currentStatus)
    ? "action_required"
    : "failed";
}
