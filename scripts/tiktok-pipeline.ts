import { createAnimalAutoCompilation } from "../lib/animal-video/auto-compilation";
import { runAnimalDiscoverySource } from "../lib/animal-video/discovery/worker";
import { listAnimalDiscoverySources } from "../lib/animal-video/repository";
import { renderAnimalProject } from "../lib/animal-video/renderer";

function numberArg(name: string, fallback: number) {
  const index = process.argv.indexOf(name);
  if (index < 0) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isFinite(value)) throw new Error(`${name} 必须提供数字`);
  return value;
}

const sourceIndex = process.argv.indexOf("--source");
const sourceId = sourceIndex >= 0 ? process.argv[sourceIndex + 1] : undefined;
if (sourceIndex >= 0 && !sourceId) throw new Error("--source 必须提供来源 ID");

const dueSource = listAnimalDiscoverySources().find((source) => (
  source.platform === "tiktok"
  && source.kind === "recommendation"
  && source.enabled
  && (source.status === "ready" || source.status === "failed")
  && Date.parse(source.nextRunAt) <= Date.now()
));
const selectedSourceId = sourceId ?? dueSource?.id;
const selectedSource = selectedSourceId
  ? listAnimalDiscoverySources().find((source) => source.id === selectedSourceId)
  : undefined;
if (selectedSource && (selectedSource.platform !== "tiktok" || selectedSource.kind !== "recommendation")) {
  throw new Error("pipeline:run 只允许 TikTok 推荐流来源");
}
const run = selectedSourceId ? await runAnimalDiscoverySource(selectedSourceId) : undefined;
if (run) {
  console.log(`视觉分类完成：新增 ${run.insertedCount}，重复 ${run.duplicateCount}。`);
  if (run.lastError) console.log(`分类未完成：${run.lastError}`);
} else {
  console.log("没有到期的 TikTok 推荐流来源，继续检查素材库。");
}

const targetCount = numberArg("--clips", 3);
const clipDurationSeconds = numberArg("--seconds", 8);
const project = createAnimalAutoCompilation({ title: `TikTok 自动合辑 ${new Date().toISOString().slice(0, 10)}`, targetCount, clipDurationSeconds });
if (!project) {
  console.log(`素材库不足 ${targetCount} 条：视觉命中素材需先在工作台确认授权并下载入库。`);
} else {
  const rendered = await renderAnimalProject(project.id);
  console.log(`自动剪辑完成：${rendered.landscapeVideoPath} / ${rendered.portraitVideoPath}`);
}
