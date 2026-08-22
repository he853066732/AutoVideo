import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";

import { runCommand, type CommandResult } from "./command";
import { buildAnimalRenderPlan } from "./render-plan";
import {
  getAnimalEditProject,
  updateAnimalEditProject,
} from "./repository";

export interface AnimalRendererDependencies {
  execute?: (command: string, args: string[]) => Promise<CommandResult>;
  executablePath?: string;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function renderAnimalProject(
  projectId: string,
  dependencies: AnimalRendererDependencies = {},
) {
  const project = getAnimalEditProject(projectId);
  if (!project) throw new Error("动物剪辑项目不存在");
  if (!["draft", "failed", "rendered"].includes(project.status)) {
    throw new Error("当前项目状态不能渲染");
  }
  const executable = dependencies.executablePath?.trim() || ffmpegPath;
  if (!executable) throw new Error("ffmpeg-static 未提供当前平台的可执行文件");
  const execute = dependencies.execute ?? runCommand;
  const outputDirectory = path.join(process.cwd(), "public", "generated", "animal", projectId);
  const landscapeVideoPath = path.join(outputDirectory, "video-landscape.mp4");
  const portraitVideoPath = path.join(outputDirectory, "video-portrait.mp4");
  const landscapeCoverPath = path.join(outputDirectory, "cover-landscape.jpg");
  const portraitCoverPath = path.join(outputDirectory, "cover-portrait.jpg");
  const sourceManifestPath = path.join(outputDirectory, "sources.json");
  mkdirSync(outputDirectory, { recursive: true });
  for (const target of [
    landscapeVideoPath,
    portraitVideoPath,
    landscapeCoverPath,
    portraitCoverPath,
    sourceManifestPath,
  ]) {
    rmSync(target, { force: true });
  }
  updateAnimalEditProject(projectId, { status: "rendering", lastError: "" });
  try {
    const landscapePlan = buildAnimalRenderPlan(project, "landscape", landscapeVideoPath);
    const portraitPlan = buildAnimalRenderPlan(project, "portrait", portraitVideoPath);
    await execute(executable, landscapePlan.args);
    await execute(executable, portraitPlan.args);
    await execute(executable, [
      "-y", "-i", landscapeVideoPath, "-frames:v", "1", "-q:v", "2", landscapeCoverPath,
    ]);
    await execute(executable, [
      "-y", "-i", portraitVideoPath, "-frames:v", "1", "-q:v", "2", portraitCoverPath,
    ]);
    const sources = project.items.map((item) => {
      if (!item.candidate) throw new Error("剪辑项目来源记录不完整");
      return {
        creatorName: item.candidate.creatorName,
        creatorHandle: item.candidate.creatorHandle,
        rightsBasis: item.candidate.rightsBasis,
        rightsNote: item.candidate.rightsNote,
        sourcePlatform: item.candidate.sourcePlatform,
        sourceUrl: item.candidate.sourceUrl,
        title: item.candidate.title,
      };
    });
    writeFileSync(sourceManifestPath, `${JSON.stringify({
      projectId,
      projectTitle: project.title,
      template: "animal_compilation_v1",
      durationSeconds: landscapePlan.durationSeconds,
      generatedAt: new Date().toISOString(),
      sources,
    }, null, 2)}\n`, { encoding: "utf8" });
    updateAnimalEditProject(projectId, {
      status: "rendered",
      landscapeVideoPath,
      portraitVideoPath,
      landscapeCoverPath,
      portraitCoverPath,
      sourceManifestPath,
      lastError: "",
    });
    return getAnimalEditProject(projectId)!;
  } catch (error) {
    const message = errorMessage(error);
    updateAnimalEditProject(projectId, { status: "failed", lastError: message });
    throw new Error(message, { cause: error });
  }
}
