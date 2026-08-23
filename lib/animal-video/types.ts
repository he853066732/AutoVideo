export type AnimalSourcePlatform = "youtube" | "tiktok" | "douyin" | "xiaohongshu";

export type AnimalRightsBasis = "owned" | "authorized" | "licensed" | "unknown";

export type AnimalMediaCandidateStatus =
  | "review_pending"
  | "discovered_pending"
  | "approved"
  | "downloading"
  | "downloaded"
  | "download_action_required"
  | "rejected"
  | "failed";

export type AnimalDiscoveryKind = "keyword" | "creator" | "recommendation";

export type AnimalDiscoverySourceStatus = "ready" | "running" | "paused" | "failed";

export type AnimalDiscoveryRunStatus =
  | "running"
  | "succeeded"
  | "partial"
  | "failed"
  | "paused";

export type AnimalEditProjectStatus =
  | "draft"
  | "rendering"
  | "rendered"
  | "email_queued"
  | "emailing"
  | "emailed"
  | "failed";

export type AnimalEmailDeliveryStatus = "queued" | "sending" | "sent" | "failed";

export type AnimalFeedSessionStatus = "running" | "succeeded" | "partial" | "paused" | "failed";
export type AnimalVideoObservationStatus = "observed" | "matched" | "rejected" | "imported";

export interface AnimalEvidenceFrame {
  path: string;
  seconds: number;
}

export interface AnimalVisualRule {
  id: string;
  name: string;
  requiredLabels: string[];
  excludedLabels: string[];
  minimumScore: number;
  minimumMatchingFrames: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AnimalFeedSession {
  id: string;
  sourceId: string;
  status: AnimalFeedSessionStatus;
  viewedCount: number;
  matchedCount: number;
  startedAt: string;
  finishedAt?: string;
  lastError?: string;
}

export interface AnimalVideoObservation {
  id: string;
  sessionId: string;
  ruleId?: string;
  sourceUrl: string;
  title: string;
  creatorName: string;
  creatorHandle?: string;
  evidenceFrames: AnimalEvidenceFrame[];
  score: number;
  labels: string[];
  status: AnimalVideoObservationStatus;
  candidateId?: string;
  createdAt: string;
}

export interface AnimalMediaAsset {
  id: string;
  candidateId: string;
  localPath: string;
  sha256: string;
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  fileSizeBytes: number;
  createdAt: string;
}

export interface AnimalMediaCandidate {
  id: string;
  sourcePlatform: AnimalSourcePlatform;
  externalId: string;
  sourceUrl: string;
  title: string;
  creatorName: string;
  creatorHandle?: string;
  rightsBasis: AnimalRightsBasis;
  rightsNote: string;
  status: AnimalMediaCandidateStatus;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  asset?: AnimalMediaAsset;
  discoverySourceId?: string;
  discoveryMethod?: "manual" | "youtube_api" | "browser" | "feed";
  discoveryScore?: number;
  popularity?: number;
  visualLabels?: string[];
  thumbnailUrl?: string;
  publishedAt?: string;
  lastDiscoveredAt?: string;
  discoveryCount?: number;
}

export interface AnimalDiscoverySource {
  id: string;
  platform: AnimalSourcePlatform;
  kind: AnimalDiscoveryKind;
  queryOrUrl: string;
  enabled: boolean;
  intervalMinutes: number;
  maxResults: number;
  minimumPopularity: number;
  priority: number;
  status: AnimalDiscoverySourceStatus;
  lastCursor?: string;
  lastSuccessAt?: string;
  lastError?: string;
  failureCount: number;
  nextRunAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnimalDiscoveryRun {
  id: string;
  sourceId: string;
  status: AnimalDiscoveryRunStatus;
  startedAt: string;
  finishedAt?: string;
  discoveredCount: number;
  insertedCount: number;
  duplicateCount: number;
  lastError?: string;
}

export interface AnimalEditProjectItem {
  projectId: string;
  candidateId: string;
  sortOrder: number;
  inSeconds: number;
  outSeconds: number;
  candidate?: AnimalMediaCandidate;
  asset?: AnimalMediaAsset;
}

export interface AnimalEditProject {
  id: string;
  title: string;
  status: AnimalEditProjectStatus;
  landscapeVideoPath?: string;
  portraitVideoPath?: string;
  landscapeCoverPath?: string;
  portraitCoverPath?: string;
  sourceManifestPath?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  items: AnimalEditProjectItem[];
}

export interface AnimalEmailDelivery {
  id: string;
  projectId: string;
  recipient: string;
  status: AnimalEmailDeliveryStatus;
  attemptCount: number;
  lastError?: string;
  landscapeMessageId?: string;
  portraitMessageId?: string;
  claimedAt?: string;
  sentAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnimalDashboardSnapshot {
  candidates: AnimalMediaCandidate[];
  projects: AnimalEditProject[];
  emailDeliveries: AnimalEmailDelivery[];
  discoverySources: AnimalDiscoverySource[];
  discoveryRuns: AnimalDiscoveryRun[];
  feedSessions?: AnimalFeedSession[];
  videoObservations?: AnimalVideoObservation[];
  visualRules?: AnimalVisualRule[];
}
