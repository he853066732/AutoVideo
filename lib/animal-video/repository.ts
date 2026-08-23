import { randomUUID } from "node:crypto";
import path from "node:path";

import { getDatabase } from "../database";
import { normalizeAnimalCreatorPageUrl, parseAnimalSourceUrl } from "./source-url";
import type {
  AnimalDashboardSnapshot,
  AnimalDiscoveryKind,
  AnimalDiscoveryRun,
  AnimalDiscoveryRunStatus,
  AnimalDiscoverySource,
  AnimalDiscoverySourceStatus,
  AnimalEditProject,
  AnimalEditProjectStatus,
  AnimalEmailDelivery,
  AnimalEmailDeliveryStatus,
  AnimalEvidenceFrame,
  AnimalFeedSession,
  AnimalFeedSessionStatus,
  AnimalMediaAsset,
  AnimalMediaCandidate,
  AnimalMediaCandidateStatus,
  AnimalRightsBasis,
  AnimalVideoObservation,
  AnimalVideoObservationStatus,
  AnimalVisualRule,
} from "./types";

const ALLOWED_RIGHTS = new Set<AnimalRightsBasis>([
  "owned",
  "authorized",
  "licensed",
  "unknown",
]);

export interface ImportAnimalCandidateInput {
  sourceUrl: string;
  title: string;
  creatorName: string;
  creatorHandle?: string;
  rightsBasis: AnimalRightsBasis;
  rightsNote: string;
}

export interface RecordAnimalAssetInput {
  localPath: string;
  sha256: string;
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  fileSizeBytes: number;
}

export interface CreateAnimalEditProjectInput {
  title: string;
  items: Array<{
    candidateId: string;
    inSeconds: number;
    outSeconds: number;
  }>;
}

export interface CreateAnimalDiscoverySourceInput {
  platform: AnimalMediaCandidate["sourcePlatform"];
  kind: AnimalDiscoveryKind;
  queryOrUrl: string;
  intervalMinutes: number;
  maxResults: number;
  minimumPopularity?: number;
  priority?: number;
}

export interface DiscoveredAnimalCandidateInput {
  sourceUrl: string;
  title: string;
  creatorName: string;
  creatorHandle?: string;
  thumbnailUrl?: string;
  publishedAt?: string;
  discoveredAt?: string;
  discoveryScore?: number;
  popularity?: number;
  visualLabels?: string[];
  discoveryMethod?: "youtube_api" | "browser" | "feed";
}

function requiredText(value: string, label: string) {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label}不能为空`);
  return trimmed;
}

function optionalText(value?: string) {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function mapAsset(row: Record<string, unknown>): AnimalMediaAsset {
  return {
    id: String(row.id),
    candidateId: String(row.candidate_id),
    localPath: String(row.local_path),
    sha256: String(row.sha256),
    durationSeconds: Number(row.duration_seconds),
    width: Number(row.width),
    height: Number(row.height),
    hasAudio: Boolean(row.has_audio),
    fileSizeBytes: Number(row.file_size_bytes),
    createdAt: String(row.created_at),
  };
}

function getAnimalAsset(candidateId: string) {
  const row = getDatabase().prepare(
    "SELECT * FROM animal_media_assets WHERE candidate_id = ?",
  ).get(candidateId) as Record<string, unknown> | undefined;
  return row ? mapAsset(row) : undefined;
}

function mapCandidate(row: Record<string, unknown>): AnimalMediaCandidate {
  const id = String(row.id);
  return {
    id,
    sourcePlatform: row.source_platform as AnimalMediaCandidate["sourcePlatform"],
    externalId: String(row.external_id),
    sourceUrl: String(row.source_url),
    title: String(row.title),
    creatorName: String(row.creator_name),
    creatorHandle: row.creator_handle ? String(row.creator_handle) : undefined,
    rightsBasis: row.rights_basis as AnimalRightsBasis,
    rightsNote: String(row.rights_note),
    status: row.status as AnimalMediaCandidateStatus,
    lastError: row.last_error ? String(row.last_error) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    asset: getAnimalAsset(id),
    discoverySourceId: row.discovery_source_id ? String(row.discovery_source_id) : undefined,
    discoveryMethod: row.discovery_method as AnimalMediaCandidate["discoveryMethod"],
    discoveryScore: row.discovery_score === null || row.discovery_score === undefined
      ? undefined
      : Number(row.discovery_score),
    popularity: row.popularity === null || row.popularity === undefined
      ? undefined
      : Number(row.popularity),
    visualLabels: row.visual_labels_json
      ? JSON.parse(String(row.visual_labels_json)) as string[]
      : undefined,
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : undefined,
    publishedAt: row.published_at ? String(row.published_at) : undefined,
    lastDiscoveredAt: row.last_discovered_at ? String(row.last_discovered_at) : undefined,
    discoveryCount: row.discovery_count === null || row.discovery_count === undefined
      ? undefined
      : Number(row.discovery_count),
  };
}

function mapDiscoverySource(row: Record<string, unknown>): AnimalDiscoverySource {
  return {
    id: String(row.id),
    platform: row.platform as AnimalDiscoverySource["platform"],
    kind: row.kind as AnimalDiscoveryKind,
    queryOrUrl: String(row.query_or_url),
    enabled: Boolean(row.enabled),
    intervalMinutes: Number(row.interval_minutes),
    maxResults: Number(row.max_results),
    minimumPopularity: Number(row.minimum_popularity ?? 0),
    priority: Number(row.priority),
    status: row.status as AnimalDiscoverySourceStatus,
    lastCursor: row.last_cursor ? String(row.last_cursor) : undefined,
    lastSuccessAt: row.last_success_at ? String(row.last_success_at) : undefined,
    lastError: row.last_error ? String(row.last_error) : undefined,
    failureCount: Number(row.failure_count ?? 0),
    nextRunAt: String(row.next_run_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapDiscoveryRun(row: Record<string, unknown>): AnimalDiscoveryRun {
  return {
    id: String(row.id),
    sourceId: String(row.source_id),
    status: row.status as AnimalDiscoveryRunStatus,
    startedAt: String(row.started_at),
    finishedAt: row.finished_at ? String(row.finished_at) : undefined,
    discoveredCount: Number(row.discovered_count),
    insertedCount: Number(row.inserted_count),
    duplicateCount: Number(row.duplicate_count),
    lastError: row.last_error ? String(row.last_error) : undefined,
  };
}

function mapVisualRule(row: Record<string, unknown>): AnimalVisualRule {
  return {
    id: String(row.id),
    name: String(row.name),
    requiredLabels: JSON.parse(String(row.required_labels_json)) as string[],
    excludedLabels: JSON.parse(String(row.excluded_labels_json)) as string[],
    minimumScore: Number(row.minimum_score),
    minimumMatchingFrames: Number(row.minimum_matching_frames),
    enabled: Boolean(row.enabled),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapFeedSession(row: Record<string, unknown>): AnimalFeedSession {
  return {
    id: String(row.id),
    sourceId: String(row.source_id),
    status: row.status as AnimalFeedSessionStatus,
    viewedCount: Number(row.viewed_count),
    matchedCount: Number(row.matched_count),
    startedAt: String(row.started_at),
    finishedAt: row.finished_at ? String(row.finished_at) : undefined,
    lastError: row.last_error ? String(row.last_error) : undefined,
  };
}

function mapVideoObservation(row: Record<string, unknown>): AnimalVideoObservation {
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    ruleId: row.rule_id ? String(row.rule_id) : undefined,
    sourceUrl: String(row.source_url),
    title: String(row.title),
    creatorName: String(row.creator_name),
    creatorHandle: row.creator_handle ? String(row.creator_handle) : undefined,
    evidenceFrames: JSON.parse(String(row.evidence_frames_json)) as AnimalEvidenceFrame[],
    score: Number(row.score),
    labels: JSON.parse(String(row.labels_json)) as string[],
    status: row.status as AnimalVideoObservationStatus,
    candidateId: row.candidate_id ? String(row.candidate_id) : undefined,
    createdAt: String(row.created_at),
  };
}

function mapEmailDelivery(row: Record<string, unknown>): AnimalEmailDelivery {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    recipient: String(row.recipient),
    status: row.status as AnimalEmailDeliveryStatus,
    attemptCount: Number(row.attempt_count),
    lastError: row.last_error ? String(row.last_error) : undefined,
    landscapeMessageId: row.landscape_message_id
      ? String(row.landscape_message_id)
      : undefined,
    portraitMessageId: row.portrait_message_id ? String(row.portrait_message_id) : undefined,
    claimedAt: row.claimed_at ? String(row.claimed_at) : undefined,
    sentAt: row.sent_at ? String(row.sent_at) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function normalizeAssetPath(value: string) {
  const root = process.cwd();
  const assetRoot = path.join(/* turbopackIgnore: true */ root, "data", "animal-media");
  const resolved = path.resolve(/* turbopackIgnore: true */ root, value);
  const relativeToAssetRoot = path.relative(assetRoot, resolved);
  if (relativeToAssetRoot.startsWith("..") || path.isAbsolute(relativeToAssetRoot)) {
    throw new Error("动物素材路径必须位于 data/animal-media 目录内");
  }
  return path.relative(root, resolved).split(path.sep).join("/");
}

function normalizeGeneratedPath(value: string) {
  const slashValue = value.replaceAll("\\", "/");
  if (/^\/generated\/animal\/[^/]+\/[^/]+$/.test(slashValue)) return slashValue;
  const root = process.cwd();
  const generatedRoot = path.join(
    /* turbopackIgnore: true */ root,
    "public",
    "generated",
    "animal",
  );
  const resolved = path.resolve(/* turbopackIgnore: true */ root, value);
  const relativeToGeneratedRoot = path.relative(generatedRoot, resolved);
  if (relativeToGeneratedRoot.startsWith("..") || path.isAbsolute(relativeToGeneratedRoot)) {
    throw new Error("动物成片路径必须位于 public/generated/animal 目录内");
  }
  return `/generated/animal/${relativeToGeneratedRoot.split(path.sep).join("/")}`;
}

export function importAnimalCandidate(input: ImportAnimalCandidateInput) {
  if (!ALLOWED_RIGHTS.has(input.rightsBasis)) throw new Error("素材权利依据无效");
  const parsed = parseAnimalSourceUrl(input.sourceUrl);
  const db = getDatabase();
  const existing = db.prepare(`
    SELECT * FROM animal_media_candidates
    WHERE source_platform = ? AND external_id = ?
  `).get(parsed.platform, parsed.externalId) as Record<string, unknown> | undefined;
  if (existing) return { candidate: mapCandidate(existing), inserted: false };

  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO animal_media_candidates (
      id, source_platform, external_id, source_url, title, creator_name,
      creator_handle, rights_basis, rights_note, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'review_pending', ?, ?)
  `).run(
    id,
    parsed.platform,
    parsed.externalId,
    parsed.normalizedUrl,
    requiredText(input.title, "素材标题"),
    requiredText(input.creatorName, "原作者"),
    optionalText(input.creatorHandle) ?? null,
    input.rightsBasis,
    input.rightsNote.trim(),
    now,
    now,
  );
  return { candidate: getAnimalCandidate(id)!, inserted: true };
}

export function getAnimalCandidate(id: string) {
  const row = getDatabase().prepare(
    "SELECT * FROM animal_media_candidates WHERE id = ?",
  ).get(id) as Record<string, unknown> | undefined;
  return row ? mapCandidate(row) : undefined;
}

export function listAnimalCandidates(limit = 100) {
  const rows = getDatabase().prepare(`
    SELECT * FROM animal_media_candidates
    ORDER BY CASE status
      WHEN 'review_pending' THEN 0
      WHEN 'approved' THEN 1
      WHEN 'downloaded' THEN 2
      WHEN 'failed' THEN 3
      ELSE 4 END,
      created_at DESC
    LIMIT ?
  `).all(limit) as Record<string, unknown>[];
  return rows.map(mapCandidate);
}

function validDiscoveryPlatform(value: string): value is AnimalMediaCandidate["sourcePlatform"] {
  return ["youtube", "tiktok", "douyin", "xiaohongshu"].includes(value);
}

export function createAnimalDiscoverySource(input: CreateAnimalDiscoverySourceInput) {
  if (!validDiscoveryPlatform(input.platform)) throw new Error("发现平台无效");
  if (input.kind !== "keyword" && input.kind !== "creator" && input.kind !== "recommendation") {
    throw new Error("发现类型无效");
  }
  if (input.kind === "recommendation" && input.platform !== "tiktok") {
    throw new Error("推荐流发现目前只支持 TikTok");
  }
  const rawQueryOrUrl = requiredText(input.queryOrUrl, "关键词或创作者页面");
  const queryOrUrl = input.kind === "creator" && input.platform !== "youtube"
    ? normalizeAnimalCreatorPageUrl(input.platform, rawQueryOrUrl)
    : rawQueryOrUrl;
  if (!Number.isInteger(input.intervalMinutes) || input.intervalMinutes < 15 || input.intervalMinutes > 1440) {
    throw new Error("扫描间隔必须在 15 到 1440 分钟之间");
  }
  if (!Number.isInteger(input.maxResults) || input.maxResults < 1 || input.maxResults > 20) {
    throw new Error("单次结果数必须在 1 到 20 之间");
  }
  if (!Number.isInteger(input.minimumPopularity ?? 0) || (input.minimumPopularity ?? 0) < 0) {
    throw new Error("最低热度必须是非负整数");
  }
  const now = new Date().toISOString();
  const id = randomUUID();
  getDatabase().prepare(`
    INSERT INTO animal_discovery_sources (
      id, platform, kind, query_or_url, interval_minutes, max_results, minimum_popularity, priority,
      status, next_run_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?)
  `).run(id, input.platform, input.kind, queryOrUrl, input.intervalMinutes, input.maxResults,
    input.minimumPopularity ?? 0,
    Number.isFinite(input.priority) ? Math.trunc(input.priority!) : 0, now, now, now);
  return getAnimalDiscoverySource(id)!;
}

export function getAnimalDiscoverySource(id: string) {
  const row = getDatabase().prepare("SELECT * FROM animal_discovery_sources WHERE id = ?")
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapDiscoverySource(row) : undefined;
}

export function listAnimalDiscoverySources() {
  const rows = getDatabase().prepare(`
    SELECT * FROM animal_discovery_sources
    ORDER BY enabled DESC, priority DESC, created_at DESC
  `).all() as Record<string, unknown>[];
  return rows.map(mapDiscoverySource);
}

export function listAnimalDiscoveryRuns(limit = 30) {
  const rows = getDatabase().prepare(`
    SELECT * FROM animal_discovery_runs ORDER BY started_at DESC LIMIT ?
  `).all(limit) as Record<string, unknown>[];
  return rows.map(mapDiscoveryRun);
}

export function claimAnimalDiscoverySource(id: string, now = new Date().toISOString()) {
  const db = getDatabase();
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare("SELECT * FROM animal_discovery_sources WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!row || String(row.status) === "running") {
      db.exec("COMMIT");
      return undefined;
    }
    const activeOnPlatform = db.prepare(`
      SELECT id FROM animal_discovery_sources WHERE platform = ? AND status = 'running' AND id <> ? LIMIT 1
    `).get(String(row.platform), id);
    if (activeOnPlatform) {
      db.exec("COMMIT");
      return undefined;
    }
    const latestPlatformRun = db.prepare(`
      SELECT run.finished_at FROM animal_discovery_runs AS run
      JOIN animal_discovery_sources AS source ON source.id = run.source_id
      WHERE source.platform = ? AND run.finished_at IS NOT NULL
      ORDER BY run.finished_at DESC LIMIT 1
    `).get(String(row.platform)) as { finished_at: string } | undefined;
    if (
      latestPlatformRun
      && Date.parse(now) - Date.parse(latestPlatformRun.finished_at) < 30_000
    ) {
      throw new Error("同平台发现任务仍需等待 30 秒后再运行");
    }
    db.prepare("UPDATE animal_discovery_sources SET status = 'running', updated_at = ? WHERE id = ?")
      .run(now, id);
    const claimed = db.prepare("SELECT * FROM animal_discovery_sources WHERE id = ?").get(id) as Record<string, unknown>;
    db.exec("COMMIT");
    return mapDiscoverySource(claimed);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function startAnimalDiscoveryRun(sourceId: string) {
  const source = getAnimalDiscoverySource(sourceId);
  if (!source) throw new Error("自动发现来源不存在");
  const now = new Date().toISOString();
  const id = randomUUID();
  getDatabase().prepare(`
    INSERT INTO animal_discovery_runs (id, source_id, status, started_at)
    VALUES (?, ?, 'running', ?)
  `).run(id, sourceId, now);
  getDatabase().prepare(`
    UPDATE animal_discovery_sources SET status = 'running', last_error = NULL, updated_at = ? WHERE id = ?
  `).run(now, sourceId);
  return getDatabase().prepare("SELECT * FROM animal_discovery_runs WHERE id = ?")
    .get(id) as Record<string, unknown>;
}

export function finishAnimalDiscoveryRun(
  runId: string,
  input: {
    status: Exclude<AnimalDiscoveryRunStatus, "running">;
    discoveredCount: number;
    insertedCount: number;
    duplicateCount: number;
    lastError?: string;
    nextCursor?: string;
    nextRunAt: string;
    finishedAt?: string;
  },
) {
  const db = getDatabase();
  const row = db.prepare("SELECT source_id FROM animal_discovery_runs WHERE id = ?").get(runId) as
    | { source_id: string }
    | undefined;
  if (!row) throw new Error("自动发现任务不存在");
  const now = input.finishedAt ?? new Date().toISOString();
  db.prepare(`
    UPDATE animal_discovery_runs
    SET status = ?, finished_at = ?, discovered_count = ?, inserted_count = ?, duplicate_count = ?, last_error = ?
    WHERE id = ?
  `).run(input.status, now, input.discoveredCount, input.insertedCount, input.duplicateCount,
    input.lastError ?? null, runId);
  const sourceStatus: AnimalDiscoverySourceStatus = input.status === "paused"
    ? "paused" : input.status === "failed" ? "failed" : "ready";
  db.prepare(`
    UPDATE animal_discovery_sources
    SET status = ?, last_cursor = ?, last_success_at = CASE WHEN ? IN ('succeeded', 'partial') THEN ? ELSE last_success_at END,
      last_error = ?, failure_count = CASE
        WHEN ? IN ('succeeded', 'partial') THEN 0
        WHEN ? = 'failed' THEN failure_count + 1
        ELSE failure_count
      END, next_run_at = ?, updated_at = ?
    WHERE id = ?
  `).run(sourceStatus, input.nextCursor ?? null, input.status, now, input.lastError ?? null,
    input.status, input.status, input.nextRunAt, now, row.source_id);
  const finished = db.prepare("SELECT * FROM animal_discovery_runs WHERE id = ?").get(runId) as Record<string, unknown>;
  return mapDiscoveryRun(finished);
}

export function importDiscoveredAnimalCandidates(sourceId: string, inputs: DiscoveredAnimalCandidateInput[]) {
  const source = getAnimalDiscoverySource(sourceId);
  if (!source) throw new Error("自动发现来源不存在");
  const db = getDatabase();
  const now = new Date().toISOString();
  const candidateIds: string[] = [];
  let inserted = 0;
  let duplicates = 0;
  for (const input of inputs) {
    const parsed = parseAnimalSourceUrl(input.sourceUrl);
    const existing = db.prepare(`
      SELECT * FROM animal_media_candidates WHERE source_platform = ? AND external_id = ?
    `).get(parsed.platform, parsed.externalId) as Record<string, unknown> | undefined;
    if (existing) {
      duplicates += 1;
      candidateIds.push(String(existing.id));
      db.prepare(`
        UPDATE animal_media_candidates
        SET last_discovered_at = ?, discovery_count = COALESCE(discovery_count, 0) + 1,
          discovery_score = COALESCE(?, discovery_score),
          popularity = COALESCE(?, popularity),
          visual_labels_json = COALESCE(?, visual_labels_json),
          title = CASE WHEN status = 'discovered_pending' THEN ? ELSE title END,
          creator_name = CASE WHEN status = 'discovered_pending' THEN ? ELSE creator_name END,
          creator_handle = CASE WHEN status = 'discovered_pending' THEN ? ELSE creator_handle END,
          thumbnail_url = CASE WHEN status = 'discovered_pending' AND ? IS NOT NULL THEN ? ELSE thumbnail_url END,
          updated_at = ?
        WHERE id = ?
      `).run(
        input.discoveredAt ?? now,
        input.discoveryScore ?? null,
        input.popularity ?? null,
        input.visualLabels?.length ? JSON.stringify([...new Set(input.visualLabels)]) : null,
        requiredText(input.title, "素材标题"),
        requiredText(input.creatorName, "原作者"),
        optionalText(input.creatorHandle) ?? null,
        optionalText(input.thumbnailUrl) ?? null,
        optionalText(input.thumbnailUrl) ?? null,
        now,
        String(existing.id),
      );
      continue;
    }
    const id = randomUUID();
    db.prepare(`
      INSERT INTO animal_media_candidates (
        id, source_platform, external_id, source_url, title, creator_name, creator_handle,
        rights_basis, rights_note, status, discovery_source_id, discovery_method,
        discovery_score, popularity, visual_labels_json, thumbnail_url, published_at, last_discovered_at, discovery_count,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'unknown', '', 'discovered_pending', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, parsed.platform, parsed.externalId, parsed.normalizedUrl,
      requiredText(input.title, "素材标题"), requiredText(input.creatorName, "原作者"),
      optionalText(input.creatorHandle) ?? null, sourceId, input.discoveryMethod ??
      (source.platform === "youtube" ? "youtube_api" : "browser"), input.discoveryScore ?? null,
      input.popularity ?? null, input.visualLabels?.length ? JSON.stringify([...new Set(input.visualLabels)]) : null,
      optionalText(input.thumbnailUrl) ?? null, optionalText(input.publishedAt) ?? null,
      input.discoveredAt ?? now, now, now);
    inserted += 1;
    candidateIds.push(id);
  }
  return { inserted, duplicates, candidateIds };
}

export function reviewAnimalCandidate(id: string, action: "approve" | "reject") {
  const candidate = getAnimalCandidate(id);
  if (!candidate) throw new Error("动物素材候选不存在");
  if (action === "approve" && candidate.rightsBasis === "unknown") {
    throw new Error("必须确认素材权利依据后才能审核通过");
  }
  if (candidate.status === "downloaded") throw new Error("已下载素材不能重新审核");
  if (!["review_pending", "discovered_pending", "approved", "rejected", "failed"].includes(candidate.status)) {
    throw new Error("当前状态不能审核素材");
  }
  const status: AnimalMediaCandidateStatus = action === "approve" ? "approved" : "rejected";
  updateAnimalCandidate(id, { status, lastError: "" });
  return getAnimalCandidate(id)!;
}

export function updateAnimalCandidate(
  id: string,
  changes: { status?: AnimalMediaCandidateStatus; lastError?: string; thumbnailUrl?: string },
) {
  const assignments: string[] = [];
  const values: Array<string | null> = [];
  if (changes.status !== undefined) {
    assignments.push("status = ?");
    values.push(changes.status);
  }
  if (changes.lastError !== undefined) {
    assignments.push("last_error = ?");
    values.push(changes.lastError || null);
  }
  if (changes.thumbnailUrl !== undefined) {
    assignments.push("thumbnail_url = ?");
    values.push(changes.thumbnailUrl || null);
  }
  if (assignments.length === 0) return false;
  assignments.push("updated_at = ?");
  values.push(new Date().toISOString());
  const result = getDatabase().prepare(
    `UPDATE animal_media_candidates SET ${assignments.join(", ")} WHERE id = ?`,
  ).run(...values, id);
  return result.changes > 0;
}

export function updateAnimalCandidateRights(
  id: string,
  input: { rightsBasis: Exclude<AnimalRightsBasis, "unknown">; rightsNote: string },
) {
  const candidate = getAnimalCandidate(id);
  if (!candidate) throw new Error("动物素材候选不存在");
  if (!["review_pending", "discovered_pending", "rejected", "failed"].includes(candidate.status)) {
    throw new Error("当前状态不能更新权利依据");
  }
  if (!ALLOWED_RIGHTS.has(input.rightsBasis)) {
    throw new Error("素材权利依据无效");
  }
  const rightsNote = requiredText(input.rightsNote, "授权或许可说明");
  getDatabase().prepare(`
    UPDATE animal_media_candidates
    SET rights_basis = ?, rights_note = ?, updated_at = ? WHERE id = ?
  `).run(input.rightsBasis, rightsNote, new Date().toISOString(), id);
  return getAnimalCandidate(id)!;
}

export function recordAnimalAsset(candidateId: string, input: RecordAnimalAssetInput) {
  const candidate = getAnimalCandidate(candidateId);
  if (!candidate) throw new Error("动物素材候选不存在");
  if (candidate.rightsBasis === "unknown") throw new Error("未确认权利依据的素材不能入库");
  if (!["approved", "downloading", "failed"].includes(candidate.status)) {
    throw new Error("当前状态不能记录下载素材");
  }
  if (!/^[a-f0-9]{64}$/i.test(input.sha256)) throw new Error("素材 SHA-256 无效");
  if (!(input.durationSeconds > 0) || input.width < 1 || input.height < 1) {
    throw new Error("素材媒体信息无效");
  }
  const db = getDatabase();
  const duplicate = db.prepare(
    "SELECT candidate_id FROM animal_media_assets WHERE sha256 = ?",
  ).get(input.sha256) as { candidate_id: string } | undefined;
  if (duplicate && duplicate.candidate_id !== candidateId) {
    throw new Error(`素材文件与候选 ${duplicate.candidate_id} 重复`);
  }
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO animal_media_assets (
      id, candidate_id, local_path, sha256, duration_seconds, width, height,
      has_audio, file_size_bytes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(candidate_id) DO UPDATE SET
      local_path = excluded.local_path,
      sha256 = excluded.sha256,
      duration_seconds = excluded.duration_seconds,
      width = excluded.width,
      height = excluded.height,
      has_audio = excluded.has_audio,
      file_size_bytes = excluded.file_size_bytes
  `).run(
    randomUUID(),
    candidateId,
    normalizeAssetPath(input.localPath),
    input.sha256.toLowerCase(),
    input.durationSeconds,
    input.width,
    input.height,
    input.hasAudio ? 1 : 0,
    input.fileSizeBytes,
    now,
  );
  updateAnimalCandidate(candidateId, { status: "downloaded", lastError: "" });
  return getAnimalAsset(candidateId)!;
}

function getProjectItems(projectId: string) {
  const rows = getDatabase().prepare(`
    SELECT * FROM animal_edit_project_items
    WHERE project_id = ? ORDER BY sort_order
  `).all(projectId) as Record<string, unknown>[];
  return rows.map((row) => {
    const candidate = getAnimalCandidate(String(row.candidate_id));
    return {
      projectId: String(row.project_id),
      candidateId: String(row.candidate_id),
      sortOrder: Number(row.sort_order),
      inSeconds: Number(row.in_seconds),
      outSeconds: Number(row.out_seconds),
      candidate,
      asset: candidate?.asset,
    };
  });
}

function mapProject(row: Record<string, unknown>): AnimalEditProject {
  const id = String(row.id);
  return {
    id,
    title: String(row.title),
    status: row.status as AnimalEditProjectStatus,
    landscapeVideoPath: row.landscape_video_path
      ? String(row.landscape_video_path)
      : undefined,
    portraitVideoPath: row.portrait_video_path ? String(row.portrait_video_path) : undefined,
    landscapeCoverPath: row.landscape_cover_path
      ? String(row.landscape_cover_path)
      : undefined,
    portraitCoverPath: row.portrait_cover_path ? String(row.portrait_cover_path) : undefined,
    sourceManifestPath: row.source_manifest_path
      ? String(row.source_manifest_path)
      : undefined,
    lastError: row.last_error ? String(row.last_error) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    items: getProjectItems(id),
  };
}

export function createAnimalEditProject(input: CreateAnimalEditProjectInput) {
  const title = requiredText(input.title, "剪辑项目标题");
  if (input.items.length < 1 || input.items.length > 5) {
    throw new Error("剪辑项目必须包含一到五段素材");
  }
  let totalDuration = 0;
  const items = input.items.map((item, sortOrder) => {
    const candidate = getAnimalCandidate(item.candidateId);
    if (!candidate?.asset || candidate.status !== "downloaded") {
      throw new Error("剪辑项目只能使用已下载且授权明确的素材");
    }
    if (!Number.isFinite(item.inSeconds) || !Number.isFinite(item.outSeconds)) {
      throw new Error("片段入点和出点必须是有效数字");
    }
    const duration = item.outSeconds - item.inSeconds;
    if (item.inSeconds < 0 || duration < 1) throw new Error("每段素材至少保留一秒");
    if (item.outSeconds > candidate.asset.durationSeconds + 0.001) {
      throw new Error("片段出点不能超过素材时长");
    }
    totalDuration += duration;
    return { ...item, sortOrder };
  });
  if (totalDuration > 60) throw new Error("剪辑项目总时长不能超过 60 秒");

  const db = getDatabase();
  const id = randomUUID();
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      INSERT INTO animal_edit_projects (id, title, status, created_at, updated_at)
      VALUES (?, ?, 'draft', ?, ?)
    `).run(id, title, now, now);
    const insertItem = db.prepare(`
      INSERT INTO animal_edit_project_items (
        project_id, candidate_id, sort_order, in_seconds, out_seconds
      ) VALUES (?, ?, ?, ?, ?)
    `);
    for (const item of items) {
      insertItem.run(id, item.candidateId, item.sortOrder, item.inSeconds, item.outSeconds);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return getAnimalEditProject(id)!;
}

export function getAnimalEditProject(id: string) {
  const row = getDatabase().prepare(
    "SELECT * FROM animal_edit_projects WHERE id = ?",
  ).get(id) as Record<string, unknown> | undefined;
  return row ? mapProject(row) : undefined;
}

export function listAnimalEditProjects(limit = 50) {
  const rows = getDatabase().prepare(`
    SELECT * FROM animal_edit_projects ORDER BY created_at DESC LIMIT ?
  `).all(limit) as Record<string, unknown>[];
  return rows.map(mapProject);
}

export function updateAnimalEditProject(
  id: string,
  changes: Partial<Pick<
    AnimalEditProject,
    | "status"
    | "landscapeVideoPath"
    | "portraitVideoPath"
    | "landscapeCoverPath"
    | "portraitCoverPath"
    | "sourceManifestPath"
    | "lastError"
  >>,
) {
  const source = {
    status: changes.status,
    landscape_video_path: changes.landscapeVideoPath === undefined
      ? undefined
      : normalizeGeneratedPath(changes.landscapeVideoPath),
    portrait_video_path: changes.portraitVideoPath === undefined
      ? undefined
      : normalizeGeneratedPath(changes.portraitVideoPath),
    landscape_cover_path: changes.landscapeCoverPath === undefined
      ? undefined
      : normalizeGeneratedPath(changes.landscapeCoverPath),
    portrait_cover_path: changes.portraitCoverPath === undefined
      ? undefined
      : normalizeGeneratedPath(changes.portraitCoverPath),
    source_manifest_path: changes.sourceManifestPath === undefined
      ? undefined
      : normalizeGeneratedPath(changes.sourceManifestPath),
    last_error: changes.lastError,
  };
  const assignments: string[] = [];
  const values: Array<string | null> = [];
  for (const [column, value] of Object.entries(source)) {
    if (value === undefined) continue;
    assignments.push(`${column} = ?`);
    values.push(column === "last_error" && value === "" ? null : value);
  }
  if (assignments.length === 0) return false;
  assignments.push("updated_at = ?");
  values.push(new Date().toISOString());
  const result = getDatabase().prepare(
    `UPDATE animal_edit_projects SET ${assignments.join(", ")} WHERE id = ?`,
  ).run(...values, id);
  return result.changes > 0;
}

export function listAnimalEmailDeliveries() {
  const rows = getDatabase().prepare(`
    SELECT * FROM animal_email_deliveries ORDER BY created_at DESC
  `).all() as Record<string, unknown>[];
  return rows.map(mapEmailDelivery);
}

export function queueAnimalEmailDelivery(projectId: string, recipient: string) {
  const project = getAnimalEditProject(projectId);
  if (!project) throw new Error("动物剪辑项目不存在");
  const existing = getDatabase().prepare(
    "SELECT id FROM animal_email_deliveries WHERE project_id = ?",
  ).get(projectId);
  if (existing) return false;
  if (project.status !== "rendered") throw new Error("只有已渲染项目才能发送邮件");
  const now = new Date().toISOString();
  const result = getDatabase().prepare(`
    INSERT OR IGNORE INTO animal_email_deliveries (
      id, project_id, recipient, status, created_at, updated_at
    ) VALUES (?, ?, ?, 'queued', ?, ?)
  `).run(randomUUID(), projectId, requiredText(recipient, "收件邮箱"), now, now);
  if (result.changes > 0) updateAnimalEditProject(projectId, { status: "email_queued" });
  return result.changes > 0;
}

export function claimNextAnimalEmailDelivery(maxAttempts = 3) {
  const db = getDatabase();
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare(`
      SELECT * FROM animal_email_deliveries
      WHERE status IN ('queued', 'failed') AND attempt_count < ?
      ORDER BY created_at, id LIMIT 1
    `).get(maxAttempts) as Record<string, unknown> | undefined;
    if (!row) {
      db.exec("COMMIT");
      return undefined;
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE animal_email_deliveries
      SET status = 'sending', attempt_count = attempt_count + 1,
        claimed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(now, now, String(row.id));
    db.prepare(`
      UPDATE animal_edit_projects SET status = 'emailing', updated_at = ? WHERE id = ?
    `).run(now, String(row.project_id));
    const claimed = db.prepare(
      "SELECT * FROM animal_email_deliveries WHERE id = ?",
    ).get(String(row.id)) as Record<string, unknown>;
    db.exec("COMMIT");
    return mapEmailDelivery(claimed);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function updateAnimalEmailDelivery(
  id: string,
  changes: Partial<Pick<
    AnimalEmailDelivery,
    | "status"
    | "lastError"
    | "landscapeMessageId"
    | "portraitMessageId"
    | "sentAt"
  >>,
) {
  const source = {
    status: changes.status,
    last_error: changes.lastError,
    landscape_message_id: changes.landscapeMessageId,
    portrait_message_id: changes.portraitMessageId,
    sent_at: changes.sentAt,
  };
  const assignments: string[] = [];
  const values: Array<string | null> = [];
  for (const [column, value] of Object.entries(source)) {
    if (value === undefined) continue;
    assignments.push(`${column} = ?`);
    values.push(column === "last_error" && value === "" ? null : value);
  }
  if (assignments.length === 0) return false;
  assignments.push("updated_at = ?");
  values.push(new Date().toISOString());
  const db = getDatabase();
  const result = db.prepare(
    `UPDATE animal_email_deliveries SET ${assignments.join(", ")} WHERE id = ?`,
  ).run(...values, id);
  const row = db.prepare(
    "SELECT project_id, status FROM animal_email_deliveries WHERE id = ?",
  ).get(id) as { project_id: string; status: AnimalEmailDeliveryStatus } | undefined;
  if (row?.status === "sent") updateAnimalEditProject(row.project_id, { status: "emailed" });
  if (row?.status === "failed") updateAnimalEditProject(row.project_id, { status: "rendered" });
  return result.changes > 0;
}

export function createAnimalVisualRule(input: {
  name: string;
  requiredLabels: string[];
  excludedLabels: string[];
  minimumScore: number;
  minimumMatchingFrames: number;
}) {
  const requiredLabels = input.requiredLabels.map((item) => requiredText(item, "必需标签"));
  const excludedLabels = input.excludedLabels.map((item) => requiredText(item, "排除标签"));
  if (!(input.minimumScore >= 0 && input.minimumScore <= 1)) throw new Error("视觉规则最低分必须在 0 到 1 之间");
  if (!Number.isInteger(input.minimumMatchingFrames) || input.minimumMatchingFrames < 1 || input.minimumMatchingFrames > 5) {
    throw new Error("视觉规则命中帧数必须在 1 到 5 之间");
  }
  const id = randomUUID();
  const now = new Date().toISOString();
  getDatabase().prepare(`
    INSERT INTO animal_visual_rules (
      id, name, required_labels_json, excluded_labels_json, minimum_score, minimum_matching_frames,
      enabled, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(id, requiredText(input.name, "视觉规则名称"), JSON.stringify(requiredLabels), JSON.stringify(excludedLabels),
    input.minimumScore, input.minimumMatchingFrames, now, now);
  return mapVisualRule(getDatabase().prepare("SELECT * FROM animal_visual_rules WHERE id = ?").get(id) as Record<string, unknown>);
}

export function getAnimalVisualRule(id: string) {
  const row = getDatabase().prepare("SELECT * FROM animal_visual_rules WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? mapVisualRule(row) : undefined;
}

export function listAnimalVisualRules() {
  const rows = getDatabase().prepare("SELECT * FROM animal_visual_rules ORDER BY created_at DESC").all() as Record<string, unknown>[];
  return rows.map(mapVisualRule);
}

export function createAnimalFeedSession(sourceId: string) {
  const source = getAnimalDiscoverySource(sourceId);
  if (!source) throw new Error("自动发现来源不存在");
  if (source.platform !== "tiktok" || source.kind !== "recommendation") {
    throw new Error("只有 TikTok 推荐流来源可以创建刷流会话");
  }
  const id = randomUUID();
  const now = new Date().toISOString();
  getDatabase().prepare(`
    INSERT INTO animal_feed_sessions (id, source_id, status, started_at)
    VALUES (?, ?, 'running', ?)
  `).run(id, sourceId, now);
  return getAnimalFeedSession(id)!;
}

export function getAnimalFeedSession(id: string) {
  const row = getDatabase().prepare("SELECT * FROM animal_feed_sessions WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? mapFeedSession(row) : undefined;
}

export function listAnimalFeedSessions(sourceId?: string) {
  const rows = sourceId
    ? getDatabase().prepare("SELECT * FROM animal_feed_sessions WHERE source_id = ? ORDER BY started_at DESC").all(sourceId)
    : getDatabase().prepare("SELECT * FROM animal_feed_sessions ORDER BY started_at DESC").all();
  return (rows as Record<string, unknown>[]).map(mapFeedSession);
}

export function finishAnimalFeedSession(id: string, input: {
  status: Exclude<AnimalFeedSessionStatus, "running">;
  viewedCount: number;
  matchedCount: number;
  lastError?: string;
}) {
  const now = new Date().toISOString();
  const result = getDatabase().prepare(`
    UPDATE animal_feed_sessions
    SET status = ?, viewed_count = ?, matched_count = ?, finished_at = ?, last_error = ?
    WHERE id = ?
  `).run(input.status, input.viewedCount, input.matchedCount, now, input.lastError ?? null, id);
  if (result.changes === 0) throw new Error("刷流会话不存在");
  return getAnimalFeedSession(id)!;
}

export function recordAnimalVideoObservation(input: {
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
}) {
  if (!getAnimalFeedSession(input.sessionId)) throw new Error("刷流会话不存在");
  if (input.ruleId && !getAnimalVisualRule(input.ruleId)) throw new Error("视觉规则不存在");
  parseAnimalSourceUrl(input.sourceUrl);
  if (input.evidenceFrames.length < 1 || input.evidenceFrames.length > 5) throw new Error("证据帧数量必须在 1 到 5 之间");
  if (!input.evidenceFrames.every((frame) => frame.path.startsWith("/generated/animal/") && frame.seconds >= 0)) {
    throw new Error("证据帧路径或时间无效");
  }
  if (!(input.score >= 0 && input.score <= 1)) throw new Error("视觉评分必须在 0 到 1 之间");
  const id = randomUUID();
  const now = new Date().toISOString();
  getDatabase().prepare(`
    INSERT INTO animal_video_observations (
      id, session_id, rule_id, source_url, title, creator_name, creator_handle,
      evidence_frames_json, score, labels_json, status, candidate_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.sessionId, input.ruleId ?? null, parseAnimalSourceUrl(input.sourceUrl).normalizedUrl,
    requiredText(input.title, "视频标题"), requiredText(input.creatorName, "原作者"), optionalText(input.creatorHandle) ?? null,
    JSON.stringify(input.evidenceFrames), input.score, JSON.stringify(input.labels), input.status,
    input.candidateId ?? null, now);
  return mapVideoObservation(getDatabase().prepare("SELECT * FROM animal_video_observations WHERE id = ?").get(id) as Record<string, unknown>);
}

export function listAnimalVideoObservations(sessionId?: string) {
  const rows = sessionId
    ? getDatabase().prepare("SELECT * FROM animal_video_observations WHERE session_id = ? ORDER BY created_at DESC").all(sessionId)
    : getDatabase().prepare("SELECT * FROM animal_video_observations ORDER BY created_at DESC").all();
  return (rows as Record<string, unknown>[]).map(mapVideoObservation);
}

export function getAnimalDashboardSnapshot(): AnimalDashboardSnapshot {
  return {
    candidates: listAnimalCandidates(),
    projects: listAnimalEditProjects(),
    emailDeliveries: listAnimalEmailDeliveries(),
    discoverySources: listAnimalDiscoverySources(),
    discoveryRuns: listAnimalDiscoveryRuns(),
    feedSessions: listAnimalFeedSessions(),
    videoObservations: listAnimalVideoObservations(),
    visualRules: listAnimalVisualRules(),
  };
}
