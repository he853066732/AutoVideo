import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

import { closeDatabase, getDatabase } from "../lib/database";
import { ensureDemoData } from "../lib/seed";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "xptt-seed-policy-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(tempDir, "test.db");
delete process.env.ENABLE_X_PIPELINE;

after(() => {
  closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

test("默认初始化只写入 PTT 演示候选", () => {
  ensureDemoData();
  const rows = getDatabase()
    .prepare("SELECT platform, COUNT(*) AS count FROM source_posts GROUP BY platform")
    .all() as Array<{ platform: string; count: number }>;

  assert.deepEqual(rows.map((row) => row.platform), ["ptt"]);
  assert.ok(Number(rows[0]?.count) > 0);
});
