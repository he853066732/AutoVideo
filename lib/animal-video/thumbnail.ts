import { mkdirSync } from "node:fs";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";

import { runCommand, type CommandResult } from "./command";

export async function createAnimalThumbnail(
  candidateId: string,
  videoPath: string,
  options: {
    executablePath?: string;
    execute?: (command: string, args: string[]) => Promise<CommandResult>;
  } = {},
) {
  const executable = options.executablePath?.trim() || ffmpegPath;
  if (!executable) throw new Error("ffmpeg-static 未提供当前平台的可执行文件");
  const outputDirectory = path.join(process.cwd(), "public", "generated", "animal", "thumbnails");
  const outputPath = path.join(outputDirectory, `${candidateId}.jpg`);
  mkdirSync(outputDirectory, { recursive: true });
  await (options.execute ?? runCommand)(executable, [
    "-y", "-ss", "0.5", "-i", videoPath, "-frames:v", "1", "-q:v", "3", outputPath,
  ]);
  return `/generated/animal/thumbnails/${candidateId}.jpg`;
}
