import { randomUUID } from "node:crypto";
import path from "node:path";

import { getDatabase } from "../database";
import {
  PUBLISHING_PLATFORMS,
  PUBLISHING_TASK_STATUSES,
  type PublishingPlatform,
  type PublishingTask,
  type PublishingTaskStatus,
} from "./types";

const platformSet = new Set<string>(PUBLISHING_PLATFORMS);
const statusSet = new Set<string>(PUBLISHING_TASK_STATUSES);

function requiredText(value: string, label: string) {
  const result = value.trim();
  if (!result) throw new Error(`${label}不能为空`);
  return result;
}

function optionalText(value?: string) {
  return value?.trim() || undefined;
}

function mapTask(row: Record<string, unknown>): PublishingTask {
  return {
    id: String(row.id),
    platform: row.platform as PublishingPlatform,
    videoPath: String(row.video_path),
    sourceUrl: row.source_url ? String(row.source_url) : undefined,
    title: String(row.title),
    description: String(row.description),
    tags: JSON.parse(String(row.tags_json)) as string[],
    status: row.status as PublishingTaskStatus,
    deviceId: row.device_id ? String(row.device_id) : undefined,
    lastStep: row.last_step ? String(row.last_step) : undefined,
    lastError: row.last_error ? String(row.last_error) : undefined,
    claimedAt: row.claimed_at ? String(row.claimed_at) : undefined,
    finishedAt: row.finished_at ? String(row.finished_at) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function createPublishingTask(input: {
  platform: PublishingPlatform;
  videoPath: string;
  sourceUrl?: string;
  title: string;
  description?: string;
  tags?: string[];
}) {
  if (!platformSet.has(input.platform)) throw new Error("不支持的发布平台");
  const videoPath = path.resolve(requiredText(input.videoPath, "视频路径"));
  const sourceUrl = optionalText(input.sourceUrl);
  if (sourceUrl) {
    const parsed = new URL(sourceUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error("原视频地址必须是 HTTP(S) 地址");
  }
  const tags = [...new Set((input.tags ?? []).map((tag) => tag.trim()).filter(Boolean))];
  const id = randomUUID();
  const now = new Date().toISOString();
  getDatabase().prepare(`
    INSERT INTO publishing_tasks (
      id, platform, video_path, source_url, title, description, tags_json, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)
  `).run(id, input.platform, videoPath, sourceUrl ?? null, requiredText(input.title, "标题"), optionalText(input.description) ?? "",
    JSON.stringify(tags), now, now);
  return getPublishingTask(id)!;
}

export function createPublishingTaskIfAbsent(input: Parameters<typeof createPublishingTask>[0]) {
  const videoPath = path.resolve(requiredText(input.videoPath, "视频路径"));
  const existing = getDatabase().prepare(`
    SELECT * FROM publishing_tasks
    WHERE platform = ? AND video_path = ? AND status <> 'cancelled'
    ORDER BY created_at DESC LIMIT 1
  `).get(input.platform, videoPath) as Record<string, unknown> | undefined;
  if (existing) {
    if (!existing.source_url && optionalText(input.sourceUrl)) {
      getDatabase().prepare("UPDATE publishing_tasks SET source_url = ?, updated_at = ? WHERE id = ?")
        .run(input.sourceUrl!.trim(), new Date().toISOString(), String(existing.id));
      return getPublishingTask(String(existing.id))!;
    }
    return mapTask(existing);
  }
  return createPublishingTask({ ...input, videoPath });
}

export function getPublishingTask(id: string) {
  const row = getDatabase().prepare("SELECT * FROM publishing_tasks WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? mapTask(row) : undefined;
}

export function listPublishingTasks(limit = 100) {
  const rows = getDatabase().prepare(
    "SELECT * FROM publishing_tasks ORDER BY created_at DESC LIMIT ?",
  ).all(Math.max(1, Math.min(limit, 500))) as Record<string, unknown>[];
  return rows.map(mapTask);
}

export function claimNextPublishingTask(deviceId: string, platform?: PublishingPlatform, requestedVideoPath?: string) {
  const normalizedDeviceId = requiredText(deviceId, "设备编号");
  if (platform && !platformSet.has(platform)) throw new Error("不支持的发布平台");
  const videoPath = requestedVideoPath ? path.resolve(requiredText(requestedVideoPath, "视频路径")) : undefined;
  const db = getDatabase();
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const active = db.prepare(`
      SELECT * FROM publishing_tasks
      WHERE device_id = ? AND status IN ('claimed', 'downloading', 'preparing', 'waiting_for_confirmation', 'uploading')
      ${platform ? "AND platform = ?" : ""}
      ORDER BY claimed_at ASC LIMIT 1
    `).get(...(platform ? [normalizedDeviceId, platform] : [normalizedDeviceId])) as Record<string, unknown> | undefined;
    if (active) {
      db.exec("COMMIT");
      return mapTask(active);
    }
    const row = (platform && videoPath
      ? db.prepare("SELECT id FROM publishing_tasks WHERE status = 'queued' AND platform = ? AND video_path = ? ORDER BY created_at ASC LIMIT 1").get(platform, videoPath)
      : platform
        ? db.prepare("SELECT id FROM publishing_tasks WHERE status = 'queued' AND platform = ? ORDER BY created_at ASC LIMIT 1").get(platform)
        : videoPath
          ? db.prepare("SELECT id FROM publishing_tasks WHERE status = 'queued' AND video_path = ? ORDER BY created_at ASC LIMIT 1").get(videoPath)
          : db.prepare("SELECT id FROM publishing_tasks WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1").get()) as { id: string } | undefined;
    if (!row) {
      db.exec("COMMIT");
      return undefined;
    }
    db.prepare(`
      UPDATE publishing_tasks
      SET status = 'claimed', device_id = ?, claimed_at = ?, updated_at = ?, last_error = NULL
      WHERE id = ? AND status = 'queued'
    `).run(normalizedDeviceId, now, now, row.id);
    db.exec("COMMIT");
    return getPublishingTask(row.id);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function updatePublishingTask(id: string, input: {
  status?: PublishingTaskStatus;
  lastStep?: string;
  lastError?: string;
}) {
  if (input.status && !statusSet.has(input.status)) throw new Error("无效的发布任务状态");
  const current = getPublishingTask(id);
  if (!current) return undefined;
  const now = new Date().toISOString();
  const finishedAt = input.status && ["published", "failed", "cancelled"].includes(input.status) ? now : undefined;
  getDatabase().prepare(`
    UPDATE publishing_tasks SET
      status = COALESCE(?, status),
      last_step = COALESCE(?, last_step),
      last_error = CASE WHEN ? IS NULL THEN last_error WHEN ? = '' THEN NULL ELSE ? END,
      finished_at = COALESCE(?, finished_at),
      updated_at = ?
    WHERE id = ?
  `).run(input.status ?? null, optionalText(input.lastStep) ?? null, input.lastError ?? null,
    input.lastError ?? null, input.lastError ?? null, finishedAt ?? null, now, id);
  return getPublishingTask(id);
}
