import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

type DbHolder = typeof globalThis & { __tiktokPipelineDb?: DatabaseSync };
const globalDb = globalThis as DbHolder;

function databasePath() {
  if (process.env.TIKTOK_PIPELINE_DATABASE_PATH || process.env.HOTSPOT_DATABASE_PATH) {
    const configuredPath = path.resolve(
      process.env.TIKTOK_PIPELINE_DATABASE_PATH ?? process.env.HOTSPOT_DATABASE_PATH!,
    );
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

    CREATE TABLE IF NOT EXISTS animal_media_candidates (
      id TEXT PRIMARY KEY,
      source_platform TEXT NOT NULL,
      external_id TEXT NOT NULL,
      source_url TEXT NOT NULL,
      title TEXT NOT NULL,
      chinese_title TEXT,
      chinese_description TEXT,
      creator_name TEXT NOT NULL,
      creator_handle TEXT,
      rights_basis TEXT NOT NULL,
      rights_note TEXT NOT NULL,
      status TEXT NOT NULL,
      last_error TEXT,
      discovery_source_id TEXT,
      discovery_method TEXT NOT NULL DEFAULT 'feed',
      discovery_score REAL,
      popularity INTEGER,
      visual_labels_json TEXT,
      major_category TEXT,
      minor_category TEXT,
      content_tags_json TEXT,
      scene_tags_json TEXT,
      format_tags_json TEXT,
      compilation_type TEXT,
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

    CREATE TABLE IF NOT EXISTS animal_discovery_sources (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL DEFAULT 'tiktok',
      kind TEXT NOT NULL DEFAULT 'recommendation',
      query_or_url TEXT NOT NULL DEFAULT 'for-you',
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

    CREATE INDEX IF NOT EXISTS idx_animal_candidates_status
      ON animal_media_candidates(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS animal_browse_logs (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_animal_browse_logs_created ON animal_browse_logs(created_at DESC);
    INSERT OR IGNORE INTO animal_browse_logs (id, created_at, payload_json)
    SELECT 'legacy-' || o.id, o.created_at, json_object(
      'id', 'legacy-' || o.id, 'sourceId', s.source_id, 'createdAt', o.created_at, 'updatedAt', o.created_at,
      'sourceUrl', o.source_url, 'title', o.title, 'description', o.title, 'creatorName', o.creator_name,
      'evidenceFrames', json(o.evidence_frames_json), 'status', 'historical',
      'reason', '历史记录：仅保留当时的截图和标签，完整模型结果及点赞状态未记录。',
      'likeAction', 'unknown', 'candidateId', o.candidate_id, 'labels', json(o.labels_json))
    FROM animal_video_observations o JOIN animal_feed_sessions s ON s.id = o.session_id
    WHERE NOT EXISTS (SELECT 1 FROM animal_browse_logs b WHERE b.id NOT LIKE 'legacy-%' AND json_extract(b.payload_json, '$.sourceUrl') = o.source_url
      AND json_extract(b.payload_json, '$.candidateId') = o.candidate_id);
    CREATE INDEX IF NOT EXISTS idx_animal_projects_status
      ON animal_edit_projects(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_discovery_sources_due
      ON animal_discovery_sources(enabled, next_run_at, priority DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_discovery_runs_source
      ON animal_discovery_runs(source_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_feed_sessions_source
      ON animal_feed_sessions(source_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_animal_video_observations_session
      ON animal_video_observations(session_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS publishing_tasks (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      video_path TEXT NOT NULL,
      source_url TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL,
      device_id TEXT,
      last_step TEXT,
      last_error TEXT,
      claimed_at TEXT,
      finished_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_publishing_tasks_queue
      ON publishing_tasks(status, created_at ASC);
  `);

  const publishingColumns = new Set(
    (db.prepare("PRAGMA table_info(publishing_tasks)").all() as { name: string }[])
      .map((column) => column.name),
  );
  if (!publishingColumns.has("source_url")) {
    db.exec("ALTER TABLE publishing_tasks ADD COLUMN source_url TEXT");
  }
  db.exec(`
    UPDATE publishing_tasks
    SET source_url = (
      SELECT candidate.source_url
      FROM animal_media_assets asset
      JOIN animal_media_candidates candidate ON candidate.id = asset.candidate_id
      WHERE instr(publishing_tasks.video_path, candidate.id) > 0
      LIMIT 1
    )
    WHERE source_url IS NULL
      AND EXISTS (
        SELECT 1 FROM animal_media_candidates candidate
        WHERE instr(publishing_tasks.video_path, candidate.id) > 0
      );
  `);

  const candidateColumns = new Set(
    (db.prepare("PRAGMA table_info(animal_media_candidates)").all() as { name: string }[])
      .map((column) => column.name),
  );
  const candidateMigrations: Array<[string, string]> = [
    ["discovery_source_id", "TEXT"],
    ["discovery_method", "TEXT NOT NULL DEFAULT 'feed'"],
    ["discovery_score", "REAL"],
    ["popularity", "INTEGER"],
    ["visual_labels_json", "TEXT"],
    ["chinese_title", "TEXT"],
    ["chinese_description", "TEXT"],
    ["major_category", "TEXT"],
    ["minor_category", "TEXT"],
    ["content_tags_json", "TEXT"],
    ["scene_tags_json", "TEXT"],
    ["format_tags_json", "TEXT"],
    ["compilation_type", "TEXT"],
    ["thumbnail_url", "TEXT"],
    ["published_at", "TEXT"],
    ["last_discovered_at", "TEXT"],
    ["discovery_count", "INTEGER NOT NULL DEFAULT 0"],
  ];
  for (const [column, definition] of candidateMigrations) {
    if (!candidateColumns.has(column)) {
      db.exec(`ALTER TABLE animal_media_candidates ADD COLUMN ${column} ${definition}`);
    }
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_animal_candidates_compilation_type ON animal_media_candidates(compilation_type, status, created_at DESC)");

  const sourceColumns = new Set(
    (db.prepare("PRAGMA table_info(animal_discovery_sources)").all() as { name: string }[])
      .map((column) => column.name),
  );
  for (const [column, definition] of [
    ["failure_count", "INTEGER NOT NULL DEFAULT 0"],
    ["minimum_popularity", "INTEGER NOT NULL DEFAULT 0"],
    ["auto_like_categories_json", "TEXT NOT NULL DEFAULT '[]'"],
  ] as Array<[string, string]>) {
    if (!sourceColumns.has(column)) {
      db.exec(`ALTER TABLE animal_discovery_sources ADD COLUMN ${column} ${definition}`);
    }
  }
  db.exec("PRAGMA optimize;");
}

export function getDatabase() {
  if (!globalDb.__tiktokPipelineDb) {
    globalDb.__tiktokPipelineDb = new DatabaseSync(databasePath());
    initialize(globalDb.__tiktokPipelineDb);
  }
  return globalDb.__tiktokPipelineDb;
}

export function closeDatabase() {
  if (globalDb.__tiktokPipelineDb) {
    globalDb.__tiktokPipelineDb.close();
    delete globalDb.__tiktokPipelineDb;
  }
}
