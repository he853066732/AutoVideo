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

  const sourceColumns = new Set(
    (db.prepare("PRAGMA table_info(animal_discovery_sources)").all() as { name: string }[])
      .map((column) => column.name),
  );
  for (const [column, definition] of [
    ["failure_count", "INTEGER NOT NULL DEFAULT 0"],
    ["minimum_popularity", "INTEGER NOT NULL DEFAULT 0"],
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
