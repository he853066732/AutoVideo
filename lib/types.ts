export type Platform = "x" | "ptt";
export type Topic = "tech" | "gaming" | "general";
export type CandidateStatus =
  | "review_pending"
  | "approved"
  | "rendering"
  | "rendered"
  | "email_queued"
  | "emailing"
  | "emailed"
  | "publishing"
  | "rejected"
  | "published";

export type EmailDeliveryStatus = "queued" | "sending" | "sent" | "failed";

export type PublicationPlatform = "bilibili" | "douyin" | "wechat_channels";
export type PublicationStatus =
  | "queued"
  | "launching"
  | "awaiting_login"
  | "uploading"
  | "composing"
  | "submitting"
  | "submitted"
  | "published"
  | "action_required"
  | "failed";

export interface EngagementMetrics {
  likes?: number;
  reposts?: number;
  replies?: number;
  views?: number;
  pushes?: number;
  boos?: number;
  forumHeat?: number;
  hotScore?: number;
  mainlandRelevance?: number;
  uniqueCommenters?: number;
  commentsPerHour?: number;
  averageCommentLength?: number;
  commentRepetitionRate?: number;
  commentHeatVersion?: number;
}

export interface SourceReply {
  id: string;
  author: string;
  originalText: string;
  translatedText?: string;
  engagement?: number;
}

export interface CandidateInput {
  platform: Platform;
  externalId: string;
  topic: Topic;
  board?: string;
  authorName: string;
  authorHandle?: string;
  sourceUrl: string;
  title: string;
  originalText: string;
  translatedText: string;
  sourceLanguage: string;
  publishedAt: string;
  discoveredAt?: string;
  score: number;
  riskLevel: "low" | "medium" | "high";
  riskReasons: string[];
  metrics: EngagementMetrics;
  replies: SourceReply[];
  mediaUrl?: string;
  isDemo?: boolean;
}

export interface Candidate extends CandidateInput {
  id: string;
  status: CandidateStatus;
  screenshotPath?: string;
  videoPath?: string;
  verticalScreenshotPath?: string;
  verticalVideoPath?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Publication {
  id: string;
  candidateId: string;
  platform: PublicationPlatform;
  status: PublicationStatus;
  externalId?: string;
  externalUrl?: string;
  bundlePath?: string;
  artifactDir?: string;
  lastError?: string;
  attemptCount: number;
  claimedAt?: string;
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailDelivery {
  id: string;
  candidateId: string;
  recipient: string;
  status: EmailDeliveryStatus;
  attemptCount: number;
  lastError?: string;
  landscapeMessageId?: string;
  portraitMessageId?: string;
  claimedAt?: string;
  sentAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSnapshot {
  summary: {
    total: number;
    pending: number;
    ready: number;
    published: number;
    emailed: number;
    highScore: number;
  };
  candidates: Candidate[];
  publications: Publication[];
  emailDeliveries: EmailDelivery[];
  mode: "demo" | "live";
  minimumHotScore: number;
  minimumComments: number;
  minimumForumHeat: number;
  lastScanAt?: string;
}
