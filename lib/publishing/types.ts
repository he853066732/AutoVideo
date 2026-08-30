export const PUBLISHING_PLATFORMS = ["bilibili", "douyin", "xiaohongshu", "wechat_channels"] as const;

export type PublishingPlatform = (typeof PUBLISHING_PLATFORMS)[number];

export const PUBLISHING_TASK_STATUSES = [
  "queued",
  "claimed",
  "downloading",
  "preparing",
  "waiting_for_confirmation",
  "uploading",
  "published",
  "failed",
  "cancelled",
] as const;

export type PublishingTaskStatus = (typeof PUBLISHING_TASK_STATUSES)[number];

export interface PublishingTask {
  id: string;
  platform: PublishingPlatform;
  videoPath: string;
  sourceUrl?: string;
  title: string;
  description: string;
  tags: string[];
  status: PublishingTaskStatus;
  deviceId?: string;
  lastStep?: string;
  lastError?: string;
  claimedAt?: string;
  finishedAt?: string;
  createdAt: string;
  updatedAt: string;
}
