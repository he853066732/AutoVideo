import { runAnimalDiscoverySource, runNextAnimalDiscovery } from "../lib/animal-video/discovery/worker";

const sourceIndex = process.argv.indexOf("--source");
const sourceId = sourceIndex >= 0 ? process.argv[sourceIndex + 1] : undefined;

if (sourceIndex >= 0 && !sourceId) throw new Error("--source 必须提供来源 ID");

const run = sourceId ? await runAnimalDiscoverySource(sourceId) : await runNextAnimalDiscovery();
if (!run) {
  console.log("没有到期的自动发现来源。");
} else {
  console.log(`发现任务 ${run.status}：新增 ${run.insertedCount}，重复 ${run.duplicateCount}。`);
  if (run.lastError) console.log(`原因：${run.lastError}`);
}
