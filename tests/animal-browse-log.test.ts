import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { closeDatabase } from "../lib/database";
import { createBrowseLog, getBrowseLog, listBrowseLogs, updateBrowseLog, safeLogError } from "../lib/animal-video/browse-log";
import { createAnimalDiscoverySource, createAnimalFeedSession, recordAnimalVideoObservation } from "../lib/animal-video/repository";
import { GET as listRoute } from "../app/api/animal-browse-logs/route";
import { GET as detailRoute } from "../app/api/animal-browse-logs/[id]/route";

const directory = mkdtempSync(path.join(os.tmpdir(), "browse-log-test-"));
process.env.HOTSPOT_DATABASE_PATH = path.join(directory, "test.db");
after(() => { closeDatabase(); rmSync(directory, { recursive: true, force: true }); });

test("日志分页仅返回简略字段，详情保留中文、截图和识别结果", async () => {
  let latest = "";
  for (let index = 0; index < 23; index++) latest = createBrowseLog({
    sourceId: "test-source", title: `浏览视频 ${index}`, description: "完整简介\n第二行", creatorName: "作者",
    evidenceFrames: [{ path: "/generated/animal/feed-evidence/a.jpg", seconds: 0.8 }],
    status: "observed", likeAction: "not_attempted",
  }).id;
  updateBrowseLog(latest, { status: "matched", liked: true, likeAction: "liked", assessment: {
    provider: "codex", model: "gpt-5.6-luna", reasoning: "low", sourceUrl: "https://www.tiktok.com/@x/video/741234567890",
    status: "classified", durationMs: 16000, result: { usable: true, majorCategory: "animal_pet", minorCategory: "猫", tags: ["猫"], sceneTags: ["室内"], formatTags: ["真人实拍"], riskTags: [], confidence: 0.9, reason: "一只猫", labels: ["猫"] },
  } });
  const page = listBrowseLogs();
  assert.equal(page.items.length, 20);
  assert.equal(listBrowseLogs(2).items.length, 3);
  assert.equal(listBrowseLogs(9999).page, 2);
  assert.ok(!JSON.stringify(page).includes("A cat"));
  const response = await detailRoute(new Request("http://localhost"), { params: Promise.resolve({ id: latest }) });
  const { log } = await response.json();
  assert.equal(log.description, "完整简介\n第二行");
  assert.equal(log.assessment.result.reason, "一只猫");
  assert.equal(log.likeAction, "liked");
  closeDatabase();
  assert.equal(getBrowseLog(latest)?.liked, true);
});

test("日志接口校验分页参数并返回不存在状态", async () => {
  for (const page of ["0", "-1", "NaN", "1.5"]) assert.equal((await listRoute(new Request(`http://localhost/api/animal-browse-logs?page=${page}`))).status, 400);
  assert.equal((await detailRoute(new Request("http://localhost"), { params: Promise.resolve({ id: "missing" }) })).status, 404);
});

test("旧观察记录可迁移且不会捏造模型响应或点赞状态", () => {
  const source = createAnimalDiscoverySource({ platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults: 5 });
  const session = createAnimalFeedSession(source.id);
  const observation = recordAnimalVideoObservation({ sessionId: session.id, sourceUrl: "https://www.tiktok.com/@test/video/741234567890",
    title: "旧猫咪视频", creatorName: "test", evidenceFrames: [{ path: "/generated/animal/feed-evidence/old.jpg", seconds: 1 }], score: 0.8, labels: ["猫"], status: "matched" });
  closeDatabase();
  const log = getBrowseLog(`legacy-${observation.id}`);
  assert.equal(log?.title, "旧猫咪视频");
  assert.equal(log?.status, "historical");
  assert.equal(log?.assessment, undefined);
  assert.equal(log?.liked, undefined);
  const total = listBrowseLogs().total;
  closeDatabase();
  assert.equal(listBrowseLogs().total, total);
});

test("错误日志脱敏密钥及其 URL 编码形式", () => {
  process.env.TEST_LOG_SECRET = "secret/value123";
  try { assert.equal(safeLogError("secret/value123 secret%2Fvalue123"), "[REDACTED] [REDACTED]"); }
  finally { delete process.env.TEST_LOG_SECRET; }
});
