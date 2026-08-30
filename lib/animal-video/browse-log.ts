import { randomUUID } from "node:crypto";
import { getDatabase } from "../database";
import type { BrowseLog, BrowseLogPage } from "./browse-log-types";

export function safeLogError(message: string) {
  let safe = message;
  for (const [name, secret] of Object.entries(process.env)) {
    if (/KEY|TOKEN|SECRET|PASSWORD/i.test(name) && secret && secret.length >= 6) {
      safe = safe.split(secret).join("[REDACTED]").split(encodeURIComponent(secret)).join("[REDACTED]");
    }
  }
  return safe.slice(0, 2000);
}

export function createBrowseLog(input: Omit<BrowseLog, "id" | "createdAt" | "updatedAt">) {
  const now = new Date().toISOString();
  const log: BrowseLog = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
  getDatabase().prepare("INSERT INTO animal_browse_logs (id, created_at, payload_json) VALUES (?, ?, ?)")
    .run(log.id, now, JSON.stringify(log));
  return log;
}

export function getBrowseLog(id: string): BrowseLog | undefined {
  const row = getDatabase().prepare("SELECT payload_json FROM animal_browse_logs WHERE id = ?").get(id) as { payload_json: string } | undefined;
  return row ? JSON.parse(row.payload_json) as BrowseLog : undefined;
}

export function updateBrowseLog(id: string, patch: Partial<Omit<BrowseLog, "id" | "createdAt">>) {
  const previous = getBrowseLog(id);
  if (!previous) throw new Error("浏览日志不存在");
  const log = { ...previous, ...patch, id, createdAt: previous.createdAt, updatedAt: new Date().toISOString() };
  getDatabase().prepare("UPDATE animal_browse_logs SET payload_json = ? WHERE id = ?").run(JSON.stringify(log), id);
  return log;
}

export function listBrowseLogs(page = 1): BrowseLogPage {
  const db = getDatabase();
  const pageSize = 20;
  const total = Number((db.prepare("SELECT COUNT(*) AS count FROM animal_browse_logs").get() as { count: number }).count);
  const currentPage = Math.max(1, Math.min(Math.floor(page) || 1, Math.max(1, Math.ceil(total / pageSize))));
  const rows = db.prepare(`SELECT id, created_at,
    json_extract(payload_json, '$.updatedAt') AS updatedAt,
    json_extract(payload_json, '$.title') AS title,
    json_extract(payload_json, '$.creatorName') AS creatorName,
    json_extract(payload_json, '$.status') AS status,
    json_extract(payload_json, '$.liked') AS liked,
    json_extract(payload_json, '$.likeAction') AS likeAction,
    json_extract(payload_json, '$.evidenceFrames[0].path') AS thumbnail
    FROM animal_browse_logs ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`).all(pageSize, (currentPage - 1) * pageSize);
  return { page: currentPage, pageSize, total, items: rows.map((row) => ({
    id: String(row.id), createdAt: String(row.created_at), updatedAt: String(row.updatedAt), title: String(row.title),
    creatorName: String(row.creatorName), status: row.status as BrowseLog["status"],
    likeAction: row.likeAction as BrowseLog["likeAction"],
    liked: row.liked === null ? undefined : Boolean(row.liked), thumbnail: row.thumbnail ? String(row.thumbnail) : undefined,
  })) };
}

export function linkBrowseLogCandidate(runId: string, sourceUrl: string, candidateId: string) {
  getDatabase().prepare(`UPDATE animal_browse_logs SET payload_json = json_set(payload_json, '$.candidateId', ?)
    WHERE json_extract(payload_json, '$.runId') = ? AND json_extract(payload_json, '$.sourceUrl') = ?
    AND json_extract(payload_json, '$.status') = 'matched'`).run(candidateId, runId, sourceUrl);
}
