import { createHash } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import { createRequire } from "node:module";

import { runCommand, type CommandResult } from "./command";

const require = createRequire(import.meta.url);
const bundledFfprobe = require("ffprobe-static") as { path: string };

export interface MediaProbeResult {
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  fileSizeBytes: number;
}

interface ProbePayload {
  streams?: Array<{
    codec_type?: string;
    width?: number;
    height?: number;
    duration?: string;
  }>;
  format?: {
    duration?: string;
    size?: string;
  };
}

export function parseProbeOutput(output: string): MediaProbeResult {
  let payload: ProbePayload;
  try {
    payload = JSON.parse(output) as ProbePayload;
  } catch {
    throw new Error("ffprobe 返回了无法解析的媒体信息");
  }
  const video = payload.streams?.find((stream) => stream.codec_type === "video");
  if (!video || !video.width || !video.height) throw new Error("未检测到视频流");
  const durationSeconds = Number(payload.format?.duration ?? video.duration ?? 0);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("未检测到有效视频时长");
  }
  const fileSizeBytes = Number(payload.format?.size ?? 0);
  return {
    durationSeconds,
    width: Number(video.width),
    height: Number(video.height),
    hasAudio: Boolean(payload.streams?.some((stream) => stream.codec_type === "audio")),
    fileSizeBytes: Number.isFinite(fileSizeBytes) && fileSizeBytes >= 0 ? fileSizeBytes : 0,
  };
}

export async function probeMedia(
  filePath: string,
  options: {
    executablePath?: string;
    execute?: (command: string, args: string[]) => Promise<CommandResult>;
  } = {},
) {
  const command = options.executablePath?.trim()
    || process.env.FFPROBE_PATH?.trim()
    || bundledFfprobe.path;
  const result = await (options.execute ?? runCommand)(command, [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);
  const parsed = parseProbeOutput(result.stdout);
  return {
    ...parsed,
    fileSizeBytes: parsed.fileSizeBytes || statSync(filePath).size,
  };
}

export function sha256File(filePath: string) {
  return new Promise<string>((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}
