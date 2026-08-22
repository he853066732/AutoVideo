import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import type { AnimalMediaCandidate } from "./types";
import { runCommand, type CommandResult } from "./command";

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".mkv", ".webm"]);

export interface DownloaderConfig {
  executablePath?: string;
  cookiesPath?: string;
}

export interface DownloaderInvocation {
  command: string;
  args: string[];
}

export function buildDownloaderInvocation(
  sourceUrl: string,
  outputDirectory: string,
  config: DownloaderConfig = {},
): DownloaderInvocation {
  const command = config.executablePath?.trim() || process.env.MEDIA_DOWNLOADER_PATH?.trim() || "yt-dlp";
  const cookiesPath = config.cookiesPath?.trim()
    || process.env.MEDIA_DOWNLOADER_COOKIES_PATH?.trim();
  const args = [
    "--no-playlist",
    "--no-progress",
    "--merge-output-format",
    "mp4",
    "--remux-video",
    "mp4",
  ];
  if (cookiesPath) args.push("--cookies", cookiesPath);
  args.push("--output", path.join(outputDirectory, "source.%(ext)s"), sourceUrl);
  return { command, args };
}

export interface DownloadAnimalSourceOptions extends DownloaderConfig {
  outputRoot?: string;
  execute?: (command: string, args: string[]) => Promise<CommandResult>;
}

export async function downloadAnimalSource(
  candidate: AnimalMediaCandidate,
  options: DownloadAnimalSourceOptions = {},
) {
  const outputRoot = options.outputRoot
    ? path.resolve(options.outputRoot)
    : path.join(process.cwd(), "data", "animal-media");
  const outputDirectory = path.join(outputRoot, candidate.id);
  mkdirSync(outputDirectory, { recursive: true });
  const invocation = buildDownloaderInvocation(candidate.sourceUrl, outputDirectory, options);
  await (options.execute ?? runCommand)(invocation.command, invocation.args);
  const downloaded = readdirSync(outputDirectory)
    .map((name) => path.join(outputDirectory, name))
    .filter((filePath) => existsSync(filePath) && VIDEO_EXTENSIONS.has(path.extname(filePath).toLowerCase()))
    .sort((left, right) => statSync(right).size - statSync(left).size)[0];
  if (!downloaded) throw new Error("下载器没有生成可识别的视频文件");
  return { filePath: downloaded };
}

