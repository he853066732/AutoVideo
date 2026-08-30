import { existsSync, statSync } from "node:fs";
import path from "node:path";

import { getPublishingTask } from "./repository";

export function resolvePublishingVideoFile(taskId: string) {
  const task = getPublishingTask(taskId);
  if (!task) throw new Error("发布任务不存在");
  const workspaceRoot = path.resolve(process.cwd());
  const videoPath = path.resolve(task.videoPath);
  const relative = path.relative(workspaceRoot, videoPath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("视频文件必须位于项目目录内");
  }
  if (!existsSync(videoPath) || !statSync(videoPath).isFile()) {
    throw new Error("发布视频文件不存在");
  }
  return { task, videoPath, size: statSync(videoPath).size };
}
