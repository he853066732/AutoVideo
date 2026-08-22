export type AnimalSourcePlatform = "youtube" | "tiktok" | "douyin" | "xiaohongshu";

export type AnimalRightsBasis = "owned" | "authorized" | "licensed" | "unknown";

export type AnimalMediaCandidateStatus =
  | "review_pending"
  | "approved"
  | "downloading"
  | "downloaded"
  | "rejected"
  | "failed";

export type AnimalEditProjectStatus =
  | "draft"
  | "rendering"
  | "rendered"
  | "email_queued"
  | "emailing"
  | "emailed"
  | "failed";

export type AnimalEmailDeliveryStatus = "queued" | "sending" | "sent" | "failed";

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
}

