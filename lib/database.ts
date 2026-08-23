import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { calculateMainlandRelevance, loadMainlandRelevanceConfig } from "./mainland-relevance";
import { calculatePttCommentHeat, type PttCommentHeat } from "./scoring";
import type {
  Candidate,
  CandidateInput,
  CandidateStatus,
  DashboardSnapshot,
  EmailDelivery,
  Publication,
} from "./types";
import { candidateDistributionStatus } from "./publication-state";
import { enabledContentSources, isContentSourceEnabled } from "./source-policy";
import {
  getPttMinimumComments,
  getPttMinimumForumHeat,
  getPttMinimumHotScore,
} from "./hot-threshold";

type DbHolder = typeof globalThis & { __xpttDb?: DatabaseSync };
const globalDb = globalThis as DbHolder;

function refreshStoredPttRankings(db: DatabaseSync) {
  const config = loadMainlandRelevanceConfig();
  const rows = db.prepare(`
    SELECT id, title, original_text, published_at, discovered_at, metrics_json, replies_json
    FROM source_posts
    WHERE platform = 'ptt'
  `).all() as Array<Record<string, unknown>>;
  const update = db.prepare("UPDATE source_posts SET score = ?, metrics_json = ? WHERE id = ?");
  for (const row of rows) {
    const metrics = JSON.parse(String(row.metrics_json)) as Candidate["metrics"];
    const replies = JSON.parse(String(row.replies_json)) as Candidate["replies"];
    const parsedPublishedAt = Date.parse(String(row.published_at));
    const parsedDiscoveredAt = Date.parse(String(row.discovered_at));
    const ageMinutes = Number.isNaN(parsedPublishedAt) || Number.isNaN(parsedDiscoveredAt)
      ? 1
      : Math.max(1, (parsedDiscoveredAt - parsedPublishedAt) / 60_000);
    const storedHeat = metrics.commentHeatVersion === 1
      && Number.isFinite(metrics.hotScore)
      && Number.isFinite(metrics.replies)
      && Number.isFinite(metrics.uniqueCommenters)
      && Number.isFinite(metrics.commentsPerHour)
      && Number.isFinite(metrics.averageCommentLength)
      && Number.isFinite(metrics.commentRepetitionRate)
      ? {
          score: metrics.hotScore!,
          totalComments: metrics.replies!,
          uniqueCommenters: metrics.uniqueCommenters!,
          commentsPerHour: metrics.commentsPerHour!,
          averageCommentLength: metrics.averageCommentLength!,
          repetitionRate: metrics.commentRepetitionRate!,
        } satisfies PttCommentHeat
      : calculatePttCommentHeat({
          comments: replies.map((reply) => ({ author: reply.author, text: reply.originalText })),
          ageMinutes,
        });
    const mainlandRelevance = calculateMainlandRelevance(
      { title: String(row.title), body: String(row.original_text) },
      config.keywords,
    );
    update.run(
      storedHeat.score,
      JSON.stringify({
        ...metrics,
        replies: storedHeat.totalComments,
        hotScore: storedHeat.score,
        mainlandRelevance,
        uniqueCommenters: storedHeat.uniqueCommenters,
        commentsPerHour: storedHeat.commentsPerHour,
        averageCommentLength: storedHeat.averageCommentLength,
        commentRepetitionRate: storedHeat.repetitionRate,
        commentHeatVersion: 1,
      }),
      String(row.id),
    );
  }
}

function databasePath() {
  if (process.env.HOTSPOT_DATABASE_PATH) {
    const configuredPath = path.resolve(process.env.HOTSPOT_DATABASE_PATH);
    mkdirSync(path.dirname(configuredPath), { recursive: true });
    return configuredPath;
  }
  const dataDir = path.join(/* turbopackIgnore: true */ process.cwd(), "data");
  mkdirSync(dataDir, { recursive: true });
  return path.join(dataDir, "hotspot-studio.db");
}

function initialize(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS source_posts (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      external_id TEXT NOT NULL,
      topic TEXT NOT NULL,
      board TEXT,
      author_name TEXT NOT NULL,
      author_handle TEXT,
      source_url TEXT NOT NULL,
      title TEXT NOT NULL,
      original_text TEXT NOT NULL,
      translated_text TEXT NOT NULL,
      source_language TEXT NOT NULL,
      published_at TEXT NOT NULL,
      discovered_at TEXT NOT NULL,
      score INTEGER NOT NULL,
      risk_level TEXT NOT NULL,
      risk_reasons_json TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      replies_json TEXT NOT NULL,
      media_url TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      screenshot_path TEXT,
      video_path TEXT,
      vertical_screenshot_path TEXT,
      vertical_video_path TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(platform, external_id)
    );

    CREATE TABLE IF NOT EXISTS publications (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      external_id TEXT,
      external_url TEXT,
      bundle_path TEXT,
      artifact_dir TEXT,
      last_error TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      claimed_at TEXT,
      submitted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(candidate_id, platform),
      FOREIGN KEY(candidate_id) REFERENCES source_posts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_deliveries (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL UNIQUE,
      recipient TEXT NOT NULL,
      status TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      landscape_message_id TEXT,
      portrait_message_id TEXT,
      claimed_at TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(candidate_id) REFERENCES source_posts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS animal_media_candidates (
      id TEXT PRIMARY KEY,
      source_platform TEXT NOT NULL,
      external_id TEXT NOT NULL,
      source_url TEXT NOT NULL,
      title TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      creator_handle TEXT,
      rights_basis TEXT NOT NULL,
      rights_note TEXT NOT NULL,
      status TEXT NOT NULL,
      last_error TEXT,
      discovery_source_id TEXT,
      discovery_method TEXT NOT NULL DEFAULT 'manual',
      discovery_score REAL,
      popularity INTEGER,
      visual_labels_json TEXT,
      thumbnail_url TEXT,
      published_at TEXT,
      last_discovered_at TEXT,
      discovery_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(source_platform, external_id)
    );

    CREATE TABLE IF NOT EXISTS animal_media_assets (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL UNIQUE,
      local_path TEXT NOT NULL,
      sha256 TEXT NOT NULL UNIQUE,
      duration_seconds REAL NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      has_audio INTEGER NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(candidate_id) REFERENCES animal_media_candidates(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS animal_edit_projects (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      landscape_video_path TEXT,
      portrait_video_path TEXT,
      landscape_cover_path TEXT,
      portrait_cover_path TEXT,
      source_manifest_path TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS animal_edit_project_items (
      project_id TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      in_seconds REAL NOT NULL,
      out_seconds REAL NOT NULL,
      PRIMARY KEY(project_id, sort_order),
      FOREIGN KEY(project_id) REFERENCES animal_edit_projects(id) ON DELETE CASCADE,
      FOREIGN KEY(candidate_id) REFERENCES animal_media_candidates(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS animal_email_deliveries (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL UNIQUE,
      recipient TEXT NOT NULL,
      status TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      landscape_message_id TEXT,
      portrait_message_id TEXT,
      claimed_at TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(project_id) REFERENCES animal_edit_projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS animal_discovery_sources (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      kind TEXT NOT NULL,
      query_or_url TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      interval_minutes INTEGER NOT NULL,
      max_results INTEGER NOT NULL,
      minimum_popularity INTEGER NOT NULL DEFAULT 0,
      priority INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ready',
      last_cursor TEXT,
      last_success_at TEXT,
      last_error TEXT,
      failure_count INTEGER NOT NULL DEFAULT 0,
      next_run_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS animal_discovery_runs (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      discovered_count INTEGER NOT NULL DEFAULT 0,
      inserted_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      FOREIGN KEY(source_id) REFERENCES animal_discovery_sources(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS animal_visual_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      required_labels_json TEXT NOT NULL,
      excluded_labels_json TEXT NOT NULL,
      minimum_score REAL NOT NULL,
      minimum_matching_frames INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS animal_feed_sessions (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      status TEXT NOT NULL,
      viewed_count INTEGER NOT NULL DEFAULT 0,
      matched_count INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      last_error TEXT,
      FOREIGN KEY(source_id) REFERENCES animal_discovery_sources(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS animal_video_observations (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      rule_id TEXT,
      source_url TEXT NOT NULL,
      title TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      creator_handle TEXT,
      evidence_frames_json TEXT NOT NULL,
      score REAL NOT NULL,
      labels_json TEXT NOT NULL,
      status TEXT NOT NULL,
      candidate_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(session_id, source_url),
      FOREIGN KEY(session_id) REFERENCES animal_feed_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY(rule_id) REFERENCES animal_visual_rules(id) ON DELETE SET NULL,
      FOREIGN KEY(candidate_id) REFERENCES animal_media_candidates(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_source_posts_status_score
      ON source_posts(status, score DESC);
    CREATE INDEX IF NOT EXISTS idx_source_posts_platform_published
      ON source_posts(platform, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_publications_candidate
      ON publications(candidate_id);
    CREATE INDEX IF NOT EXISTS idx_email_deliveries_status
      ON email_deliveries(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_animal_candidates_status
      ON animal_media_candidates(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_projects_status
      ON animal_edit_projects(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_email_status
      ON animal_email_deliveries(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_animal_discovery_sources_due
      ON animal_discovery_sources(enabled, next_run_at, priority DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_discovery_runs_source
      ON animal_discovery_runs(source_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_feed_sessions_source
      ON animal_feed_sessions(source_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_video_observations_session
      ON animal_video_observations(session_id, created_at DESC);
  `);
  const animalCandidateColumns = new Set(
    (db.prepare("PRAGMA table_info(animal_media_candidates)").all() as { name: string }[]).map(
      (column) => column.name,
    ),
  );
  const animalCandidateMigrations: Array<[string, string]> = [
    ["discovery_source_id", "TEXT"],
    ["discovery_method", "TEXT NOT NULL DEFAULT 'manual'"],
    ["discovery_score", "REAL"],
    ["popularity", "INTEGER"],
    ["visual_labels_json", "TEXT"],
    ["thumbnail_url", "TEXT"],
    ["published_at", "TEXT"],
    ["last_discovered_at", "TEXT"],
    ["discovery_count", "INTEGER NOT NULL DEFAULT 0"],
  ];
  for (const [column, definition] of animalCandidateMigrations) {
    if (!animalCandidateColumns.has(column)) {
      db.exec(`ALTER TABLE animal_media_candidates ADD COLUMN ${column} ${definition}`);
    }
  }
  const animalDiscoverySourceColumns = new Set(
    (db.prepare("PRAGMA table_info(animal_discovery_sources)").all() as { name: string }[]).map(
      (column) => column.name,
    ),
  );
  const animalDiscoverySourceMigrations: Array<[string, string]> = [
    ["failure_count", "INTEGER NOT NULL DEFAULT 0"],
    ["minimum_popularity", "INTEGER NOT NULL DEFAULT 0"],
  ];
  for (const [column, definition] of animalDiscoverySourceMigrations) {
    if (!animalDiscoverySourceColumns.has(column)) {
      db.exec(`ALTER TABLE animal_discovery_sources ADD COLUMN ${column} ${definition}`);
    }
  }
  const sourcePostColumns = new Set(
    (db.prepare("PRAGMA table_info(source_posts)").all() as { name: string }[]).map(
      (column) => column.name,
    ),
  );
  const sourcePostMigrations: Array<[string, string]> = [
    ["vertical_screenshot_path", "TEXT"],
    ["vertical_video_path", "TEXT"],
  ];
  for (const [column, definition] of sourcePostMigrations) {
    if (!sourcePostColumns.has(column)) {
      db.exec(`ALTER TABLE source_posts ADD COLUMN ${column} ${definition}`);
    }
  }
  const publicationColumns = new Set(
    (db.prepare("PRAGMA table_info(publications)").all() as { name: string }[]).map(
      (column) => column.name,
    ),
  );
  const migrations: Array<[string, string]> = [
    ["external_url", "TEXT"],
    ["bundle_path", "TEXT"],
    ["artifact_dir", "TEXT"],
    ["last_error", "TEXT"],
    ["attempt_count", "INTEGER NOT NULL DEFAULT 0"],
    ["claimed_at", "TEXT"],
    ["submitted_at", "TEXT"],
  ];
  for (const [column, definition] of migrations) {
    if (!publicationColumns.has(column)) {
      db.exec(`ALTER TABLE publications ADD COLUMN ${column} ${definition}`);
    }
  }
  const emailDeliveryColumns = new Set(
    (db.prepare("PRAGMA table_info(email_deliveries)").all() as { name: string }[]).map(
      (column) => column.name,
    ),
  );
  const emailDeliveryMigrations: Array<[string, string]> = [
    ["landscape_message_id", "TEXT"],
    ["portrait_message_id", "TEXT"],
  ];
  for (const [column, definition] of emailDeliveryMigrations) {
    if (!emailDeliveryColumns.has(column)) {
      db.exec(`ALTER TABLE email_deliveries ADD COLUMN ${column} ${definition}`);
    }
  }
  db.exec(`
    UPDATE publications SET status = 'queued' WHERE status = 'ready';
    UPDATE source_posts
    SET status = 'publishing'
    WHERE status = 'published'
      AND id IN (
        SELECT candidate_id
        FROM publications
        GROUP BY candidate_id
        HAVING SUM(CASE WHEN status IN ('submitted', 'published') THEN 0 ELSE 1 END) > 0
      );
  `);
  refreshStoredPttRankings(db);
  db.exec("PRAGMA optimize;");
}

export function getDatabase() {
  if (!globalDb.__xpttDb) {
    globalDb.__xpttDb = new DatabaseSync(databasePath());
    initialize(globalDb.__xpttDb);
  }
  return globalDb.__xpttDb;
}

function mapCandidate(row: Record<string, unknown>): Candidate {
  return {
    id: String(row.id),
    platform: row.platform as Candidate["platform"],
    externalId: String(row.external_id),
    topic: row.topic as Candidate["topic"],
    board: row.board ? String(row.board) : undefined,
    authorName: String(row.author_name),
    authorHandle: row.author_handle ? String(row.author_handle) : undefined,
    sourceUrl: String(row.source_url),
    title: String(row.title),
    originalText: String(row.original_text),
    translatedText: String(row.translated_text),
    sourceLanguage: String(row.source_language),
    publishedAt: String(row.published_at),
    discoveredAt: String(row.discovered_at),
    score: Number(row.score),
    riskLevel: row.risk_level as Candidate["riskLevel"],
    riskReasons: JSON.parse(String(row.risk_reasons_json)),
    metrics: JSON.parse(String(row.metrics_json)),
    replies: JSON.parse(String(row.replies_json)),
    mediaUrl: row.media_url ? String(row.media_url) : undefined,
    isDemo: Boolean(row.is_demo),
    status: row.status as CandidateStatus,
    screenshotPath: row.screenshot_path ? String(row.screenshot_path) : undefined,
    videoPath: row.video_path ? String(row.video_path) : undefined,
    verticalScreenshotPath: row.vertical_screenshot_path
      ? String(row.vertical_screenshot_path)
      : undefined,
    verticalVideoPath: row.vertical_video_path ? String(row.vertical_video_path) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapPublication(row: Record<string, unknown>): Publication {
  return {
    id: String(row.id),
    candidateId: String(row.candidate_id),
    platform: row.platform as Publication["platform"],
    status: row.status as Publication["status"],
    externalId: row.external_id ? String(row.external_id) : undefined,
    externalUrl: row.external_url ? String(row.external_url) : undefined,
    bundlePath: row.bundle_path ? String(row.bundle_path) : undefined,
    artifactDir: row.artifact_dir ? String(row.artifact_dir) : undefined,
    lastError: row.last_error ? String(row.last_error) : undefined,
    attemptCount: Number(row.attempt_count ?? 0),
    claimedAt: row.claimed_at ? String(row.claimed_at) : undefined,
    submittedAt: row.submitted_at ? String(row.submitted_at) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapEmailDelivery(row: Record<string, unknown>): EmailDelivery {
  return {
    id: String(row.id),
    candidateId: String(row.candidate_id),
    recipient: String(row.recipient),
    status: row.status as EmailDelivery["status"],
    attemptCount: Number(row.attempt_count ?? 0),
    lastError: row.last_error ? String(row.last_error) : undefined,
    landscapeMessageId: row.landscape_message_id ? String(row.landscape_message_id) : undefined,
    portraitMessageId: row.portrait_message_id ? String(row.portrait_message_id) : undefined,
    claimedAt: row.claimed_at ? String(row.claimed_at) : undefined,
    sentAt: row.sent_at ? String(row.sent_at) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function insertCandidate(input: CandidateInput) {
  const db = getDatabase();
  const now = new Date().toISOString();
  const existing = db.prepare(
    "SELECT id FROM source_posts WHERE platform = ? AND external_id = ?",
  ).get(input.platform, input.externalId) as { id: string } | undefined;
  if (existing) {
    db.prepare(`
      UPDATE source_posts
      SET score = ?, metrics_json = ?, replies_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      input.score,
      JSON.stringify(input.metrics),
      JSON.stringify(input.replies.slice(0, 100)),
      now,
      existing.id,
    );
    return false;
  }
  const id = randomUUID();
  const result = db
    .prepare(`
      INSERT OR IGNORE INTO source_posts (
        id, platform, external_id, topic, board, author_name, author_handle,
        source_url, title, original_text, translated_text, source_language,
        published_at, discovered_at, score, risk_level, risk_reasons_json,
        metrics_json, replies_json, media_url, is_demo, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      id,
      input.platform,
      input.externalId,
      input.topic,
      input.board ?? null,
      input.authorName,
      input.authorHandle ?? null,
      input.sourceUrl,
      input.title,
      input.originalText,
      input.translatedText,
      input.sourceLanguage,
      input.publishedAt,
      input.discoveredAt ?? now,
      input.score,
      input.riskLevel,
      JSON.stringify(input.riskReasons),
      JSON.stringify(input.metrics),
      JSON.stringify(input.replies.slice(0, 100)),
      input.mediaUrl ?? null,
      input.isDemo ? 1 : 0,
      "review_pending",
      now,
      now,
    );
  return result.changes > 0;
}

export function listCandidates(limit = 50) {
  const enabledSources = enabledContentSources();
  const placeholders = enabledSources.map(() => "?").join(", ");
  const minimumHotScore = getPttMinimumHotScore();
  const minimumComments = getPttMinimumComments();
  const rows = getDatabase()
    .prepare(`SELECT * FROM source_posts
      WHERE platform IN (${placeholders})
        AND (
          platform <> 'ptt'
          OR (
            (
              ? = 0
              OR COALESCE(
                CASE
                  WHEN json_valid(metrics_json)
                    THEN CAST(json_extract(metrics_json, '$.hotScore') AS REAL)
                END,
                score
              ) >= ?
            )
            AND (
              ? = 0
              OR COALESCE(
                CASE
                  WHEN json_valid(replies_json) THEN json_array_length(replies_json)
                END,
                0
              ) >= ?
            )
          )
        )
      ORDER BY CASE status WHEN 'review_pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'rendered' THEN 2 ELSE 3 END,
        score DESC, published_at DESC
      LIMIT ?`)
    .all(
      ...enabledSources,
      minimumHotScore,
      minimumHotScore,
      minimumComments,
      minimumComments,
      limit,
    ) as Record<string, unknown>[];
  return rows.map(mapCandidate);
}

export function getCandidate(id: string) {
  const row = getDatabase().prepare("SELECT * FROM source_posts WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapCandidate(row) : undefined;
}

export function getCandidateBySourceKey(platform: Candidate["platform"], externalId: string) {
  const row = getDatabase().prepare(
    "SELECT * FROM source_posts WHERE platform = ? AND external_id = ?",
  ).get(platform, externalId) as Record<string, unknown> | undefined;
  return row ? mapCandidate(row) : undefined;
}

export function listProcessedPttExternalIds() {
  const rows = getDatabase().prepare(`
    SELECT DISTINCT s.external_id
    FROM source_posts s
    LEFT JOIN email_deliveries e ON e.candidate_id = s.id
    LEFT JOIN publications p ON p.candidate_id = s.id
    WHERE s.platform = 'ptt'
      AND s.is_demo = 0
      AND (
        s.status IN ('emailed', 'published')
        OR e.status = 'sent'
        OR p.status IN ('submitted', 'published')
      )
  `).all() as Array<{ external_id: string }>;
  return new Set(rows.map((row) => String(row.external_id)));
}

export function findTopPttCandidateByIds(candidateIds: string[]) {
  if (candidateIds.length === 0) return undefined;
  const placeholders = candidateIds.map(() => "?").join(", ");
  const row = getDatabase().prepare(`
    SELECT s.* FROM source_posts s
    LEFT JOIN email_deliveries e ON e.candidate_id = s.id
    WHERE s.id IN (${placeholders})
      AND s.platform = 'ptt'
      AND s.is_demo = 0
      AND s.status = 'review_pending'
      AND e.id IS NULL
    ORDER BY s.score DESC,
      COALESCE(CAST(json_extract(s.metrics_json, '$.mainlandRelevance') AS REAL), 0) DESC,
      s.published_at DESC
    LIMIT 1
  `).get(...candidateIds) as Record<string, unknown> | undefined;
  return row ? mapCandidate(row) : undefined;
}

export function findTopNewPttCandidateSince(since: string) {
  const row = getDatabase().prepare(`
    SELECT s.* FROM source_posts s
    LEFT JOIN email_deliveries e ON e.candidate_id = s.id
    WHERE s.platform = 'ptt'
      AND s.is_demo = 0
      AND s.status = 'review_pending'
      AND s.created_at >= ?
      AND e.id IS NULL
    ORDER BY s.score DESC,
      COALESCE(CAST(json_extract(s.metrics_json, '$.mainlandRelevance') AS REAL), 0) DESC,
      s.published_at DESC
    LIMIT 1
  `).get(since) as Record<string, unknown> | undefined;
  return row ? mapCandidate(row) : undefined;
}

export function updateCandidate(
  id: string,
  changes: Partial<Pick<
    Candidate,
    | "status"
    | "screenshotPath"
    | "videoPath"
    | "verticalScreenshotPath"
    | "verticalVideoPath"
    | "translatedText"
  >>,
) {
  const allowed = [
    "status",
    "screenshot_path",
    "video_path",
    "vertical_screenshot_path",
    "vertical_video_path",
    "translated_text",
  ] as const;
  const values: string[] = [];
  const assignments: string[] = [];
  const source = {
    status: changes.status,
    screenshot_path: changes.screenshotPath,
    video_path: changes.videoPath,
    vertical_screenshot_path: changes.verticalScreenshotPath,
    vertical_video_path: changes.verticalVideoPath,
    translated_text: changes.translatedText,
  };
  for (const key of allowed) {
    const value = source[key];
    if (value !== undefined) {
      assignments.push(`${key} = ?`);
      values.push(value);
    }
  }
  if (assignments.length === 0) return false;
  assignments.push("updated_at = ?");
  values.push(new Date().toISOString(), id);
  const result = getDatabase()
    .prepare(`UPDATE source_posts SET ${assignments.join(", ")} WHERE id = ?`)
    .run(...values);
  return result.changes > 0;
}

export function listPublicationsForCandidate(candidateId: string) {
  const rows = getDatabase()
    .prepare("SELECT * FROM publications WHERE candidate_id = ? ORDER BY created_at, platform")
    .all(candidateId) as Record<string, unknown>[];
  return rows.map(mapPublication);
}

export function listEmailDeliveries() {
  const rows = getDatabase()
    .prepare("SELECT * FROM email_deliveries ORDER BY updated_at DESC")
    .all() as Record<string, unknown>[];
  return rows.map(mapEmailDelivery);
}

export function listEmailDeliveriesForCandidate(candidateId: string) {
  const rows = getDatabase()
    .prepare("SELECT * FROM email_deliveries WHERE candidate_id = ? ORDER BY created_at")
    .all(candidateId) as Record<string, unknown>[];
  return rows.map(mapEmailDelivery);
}

export function queueEmailDelivery(candidateId: string, recipient: string) {
  const candidate = getCandidate(candidateId);
  if (!candidate) throw new Error("候选内容不存在");
  if (candidate.platform !== "ptt" || candidate.isDemo) {
    throw new Error("邮件自动投递只允许真实 PTT 内容");
  }
  const db = getDatabase();
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT OR IGNORE INTO email_deliveries (
      id, candidate_id, recipient, status, created_at, updated_at
    ) VALUES (?, ?, ?, 'queued', ?, ?)
  `).run(randomUUID(), candidateId, recipient, now, now);
  if (result.changes > 0) {
    updateCandidate(candidateId, { status: "email_queued" });
    return true;
  }
  return false;
}

export function claimNextEmailDelivery(maxAttempts = 3) {
  const db = getDatabase();
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare(`
      SELECT * FROM email_deliveries
      WHERE status = 'queued' AND attempt_count < ?
      ORDER BY created_at
      LIMIT 1
    `).get(maxAttempts) as Record<string, unknown> | undefined;
    if (!row) {
      db.exec("COMMIT");
      return undefined;
    }
    const result = db.prepare(`
      UPDATE email_deliveries
      SET status = 'sending', attempt_count = attempt_count + 1,
          claimed_at = ?, last_error = NULL, updated_at = ?
      WHERE id = ? AND status = 'queued'
    `).run(now, now, String(row.id));
    if (result.changes !== 1) {
      db.exec("ROLLBACK");
      return undefined;
    }
    db.prepare("UPDATE source_posts SET status = 'emailing', updated_at = ? WHERE id = ?")
      .run(now, String(row.candidate_id));
    const claimed = db.prepare("SELECT * FROM email_deliveries WHERE id = ?")
      .get(String(row.id)) as Record<string, unknown>;
    db.exec("COMMIT");
    return mapEmailDelivery(claimed);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

type EmailDeliveryChanges = Partial<Pick<
  EmailDelivery,
  | "status"
  | "lastError"
  | "landscapeMessageId"
  | "portraitMessageId"
  | "claimedAt"
  | "sentAt"
>>;

export function updateEmailDelivery(id: string, changes: EmailDeliveryChanges) {
  const row = getDatabase().prepare("SELECT * FROM email_deliveries WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return false;
  const delivery = mapEmailDelivery(row);
  const mapping: Array<[keyof EmailDeliveryChanges, string]> = [
    ["status", "status"],
    ["lastError", "last_error"],
    ["landscapeMessageId", "landscape_message_id"],
    ["portraitMessageId", "portrait_message_id"],
    ["claimedAt", "claimed_at"],
    ["sentAt", "sent_at"],
  ];
  const assignments: string[] = [];
  const values: string[] = [];
  for (const [property, column] of mapping) {
    const value = changes[property];
    if (value !== undefined) {
      assignments.push(`${column} = ?`);
      values.push(value);
    }
  }
  if (assignments.length === 0) return false;
  const now = new Date().toISOString();
  assignments.push("updated_at = ?");
  values.push(now, id);
  const result = getDatabase()
    .prepare(`UPDATE email_deliveries SET ${assignments.join(", ")} WHERE id = ?`)
    .run(...values);
  if (result.changes > 0 && changes.status) {
    const candidate = getCandidate(delivery.candidateId);
    const candidateStatus: CandidateStatus = changes.status === "sent"
      ? "emailed"
      : changes.status === "failed"
        ? candidate?.videoPath && candidate.verticalVideoPath ? "rendered" : "approved"
        : changes.status === "queued" ? "email_queued" : "emailing";
    updateCandidate(delivery.candidateId, { status: candidateStatus });
  }
  return result.changes > 0;
}

export function requeueFailedEmailDeliveries(maxAttempts = 3) {
  const rows = getDatabase().prepare(`
    SELECT id FROM email_deliveries
    WHERE status = 'failed' AND attempt_count < ?
  `).all(maxAttempts) as Array<{ id: string }>;
  for (const row of rows) updateEmailDelivery(row.id, { status: "queued", claimedAt: "" });
  return rows.length;
}

export function getPublication(id: string) {
  const row = getDatabase().prepare("SELECT * FROM publications WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapPublication(row) : undefined;
}

export function refreshCandidateDistributionStatus(candidateId: string) {
  const publications = listPublicationsForCandidate(candidateId);
  if (publications.length === 0) return false;
  return updateCandidate(candidateId, {
    status: candidateDistributionStatus(publications.map((publication) => publication.status)),
  });
}

export function queuePublications(candidateId: string, bundlePath?: string) {
  const candidate = getCandidate(candidateId);
  if (!candidate) throw new Error("候选内容不存在");
  if (!isContentSourceEnabled(candidate.platform)) {
    throw new Error("X 平台当前已阻断，只允许发布 PTT 内容");
  }
  const db = getDatabase();
  const now = new Date().toISOString();
  const platforms: Publication["platform"][] = ["bilibili", "douyin", "wechat_channels"];
  db.exec("BEGIN");
  try {
    for (const platform of platforms) {
      db.prepare(`
        INSERT INTO publications (
          id, candidate_id, platform, status, bundle_path, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(candidate_id, platform) DO UPDATE SET
          bundle_path = COALESCE(excluded.bundle_path, publications.bundle_path),
          status = CASE
            WHEN publications.status IN ('submitting', 'submitted', 'published', 'action_required')
              THEN publications.status
            ELSE 'queued'
          END,
          last_error = CASE
            WHEN publications.status IN ('submitting', 'submitted', 'published', 'action_required')
              THEN publications.last_error
            ELSE NULL
          END,
          claimed_at = CASE
            WHEN publications.status IN ('submitting', 'submitted', 'published', 'action_required')
              THEN publications.claimed_at
            ELSE NULL
          END,
          updated_at = excluded.updated_at
      `).run(
        randomUUID(),
        candidateId,
        platform,
        "queued",
        bundlePath ?? null,
        now,
        now,
      );
    }
    db.prepare("UPDATE source_posts SET status = 'publishing', updated_at = ? WHERE id = ?")
      .run(now, candidateId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function claimNextPublication() {
  const db = getDatabase();
  const now = new Date().toISOString();
  const enabledSources = enabledContentSources();
  const placeholders = enabledSources.map(() => "?").join(", ");
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare(`
      SELECT p.* FROM publications p
      JOIN source_posts s ON s.id = p.candidate_id
      WHERE p.status = 'queued' AND s.platform IN (${placeholders})
      ORDER BY p.created_at, p.platform
      LIMIT 1
    `).get(...enabledSources) as Record<string, unknown> | undefined;
    if (!row) {
      db.exec("COMMIT");
      return undefined;
    }
    const result = db.prepare(`
      UPDATE publications
      SET status = 'launching', claimed_at = ?, attempt_count = attempt_count + 1,
          last_error = NULL, updated_at = ?
      WHERE id = ? AND status = 'queued'
    `).run(now, now, String(row.id));
    if (result.changes !== 1) {
      db.exec("ROLLBACK");
      return undefined;
    }
    const claimed = db.prepare("SELECT * FROM publications WHERE id = ?").get(String(row.id)) as
      Record<string, unknown>;
    db.exec("COMMIT");
    return mapPublication(claimed);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

type PublicationChanges = Partial<
  Pick<
    Publication,
    | "status"
    | "externalId"
    | "externalUrl"
    | "bundlePath"
    | "artifactDir"
    | "lastError"
    | "claimedAt"
    | "submittedAt"
  >
>;

export function updatePublication(id: string, changes: PublicationChanges) {
  const publication = getPublication(id);
  if (!publication) return false;
  const mapping: Array<[keyof PublicationChanges, string]> = [
    ["status", "status"],
    ["externalId", "external_id"],
    ["externalUrl", "external_url"],
    ["bundlePath", "bundle_path"],
    ["artifactDir", "artifact_dir"],
    ["lastError", "last_error"],
    ["claimedAt", "claimed_at"],
    ["submittedAt", "submitted_at"],
  ];
  const assignments: string[] = [];
  const values: string[] = [];
  for (const [property, column] of mapping) {
    const value = changes[property];
    if (value !== undefined) {
      assignments.push(`${column} = ?`);
      values.push(value);
    }
  }
  if (changes.status === "submitted" && changes.submittedAt === undefined) {
    assignments.push("submitted_at = ?");
    values.push(new Date().toISOString());
  }
  if (assignments.length === 0) return false;
  assignments.push("updated_at = ?");
  values.push(new Date().toISOString(), id);
  const result = getDatabase()
    .prepare(`UPDATE publications SET ${assignments.join(", ")} WHERE id = ?`)
    .run(...values);
  if (result.changes > 0) refreshCandidateDistributionStatus(publication.candidateId);
  return result.changes > 0;
}

export function recoverStalePublications(staleAfterMs = 30 * 60 * 1000) {
  const cutoff = new Date(Date.now() - staleAfterMs).toISOString();
  const stale = getDatabase().prepare(`
    SELECT * FROM publications
    WHERE status IN ('launching', 'uploading', 'composing', 'submitting')
      AND claimed_at IS NOT NULL AND claimed_at < ?
  `).all(cutoff) as Record<string, unknown>[];
  for (const row of stale) {
    const publication = mapPublication(row);
    updatePublication(publication.id, {
      status: publication.status === "submitting" ? "action_required" : "queued",
      lastError: "发布进程中断：任务已按提交前后状态恢复",
    });
  }
  return stale.length;
}

export function requeueAwaitingLoginPublications(platform: Publication["platform"]) {
  const now = new Date().toISOString();
  const result = getDatabase().prepare(`
    UPDATE publications
    SET status = 'queued', claimed_at = NULL, last_error = NULL, updated_at = ?
    WHERE platform = ? AND status = 'awaiting_login'
  `).run(now, platform);
  return Number(result.changes);
}

export function requeueFailedPublications(retryDelayMs = 60_000, maxAttempts = 3) {
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - retryDelayMs).toISOString();
  const result = getDatabase().prepare(`
    UPDATE publications
    SET status = 'queued', claimed_at = NULL, updated_at = ?
    WHERE status = 'failed' AND attempt_count < ? AND updated_at <= ?
  `).run(now, maxAttempts, cutoff);
  return Number(result.changes);
}

export function closeDatabase() {
  if (globalDb.__xpttDb) {
    globalDb.__xpttDb.close();
    delete globalDb.__xpttDb;
  }
}

export function setAppState(key: string, value: string) {
  getDatabase()
    .prepare("INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, value);
}

export function getDashboardSnapshot(): DashboardSnapshot {
  const candidates = listCandidates();
  const enabledSources = enabledContentSources();
  const placeholders = enabledSources.map(() => "?").join(", ");
  const publications = (
    getDatabase().prepare(`
      SELECT p.* FROM publications p
      JOIN source_posts s ON s.id = p.candidate_id
      WHERE s.platform IN (${placeholders})
      ORDER BY p.updated_at DESC LIMIT 30
    `).all(...enabledSources) as Record<string, unknown>[]
  ).map(mapPublication);
  const emailDeliveries = listEmailDeliveries().slice(0, 30);
  const lastScan = getDatabase().prepare("SELECT value FROM app_state WHERE key = 'last_scan_at'").get() as
    | { value: string }
    | undefined;
  return {
    summary: {
      total: candidates.length,
      pending: candidates.filter((item) => item.status === "review_pending").length,
      ready: candidates.filter((item) => item.status === "approved" || item.status === "rendered").length,
      published: candidates.filter((item) => item.status === "published").length,
      emailed: candidates.filter((item) => item.status === "emailed").length,
      highScore: candidates.filter((item) => item.score >= 80).length,
    },
    candidates,
    publications,
    emailDeliveries,
    mode: candidates.some((candidate) => !candidate.isDemo) ? "live" : "demo",
    minimumHotScore: getPttMinimumHotScore(),
    minimumComments: getPttMinimumComments(),
    minimumForumHeat: getPttMinimumForumHeat(),
    lastScanAt: lastScan?.value,
  };
}
