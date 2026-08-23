import { rmSync } from "node:fs";
import path from "node:path";

import { downloadAnimalSource } from "./downloader";
import { probeMedia, sha256File, type MediaProbeResult } from "./media-probe";
import { createAnimalThumbnail } from "./thumbnail";
import {
  getAnimalCandidate,
  recordAnimalAsset,
  updateAnimalCandidate,
} from "./repository";
import type { AnimalMediaCandidate } from "./types";

export interface AnimalDownloadDependencies {
  download?: (candidate: AnimalMediaCandidate) => Promise<{ filePath: string }>;
  probe?: (filePath: string) => Promise<MediaProbeResult>;
  hash?: (filePath: string) => Promise<string>;
  thumbnail?: (candidateId: string, filePath: string) => Promise<string>;
  remove?: (filePath: string) => void;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function removeDownloadedFile(filePath: string) {
  const mediaRoot = path.resolve(process.cwd(), "data", "animal-media");
  const resolved = path.resolve(filePath);
  const relative = path.relative(mediaRoot, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return;
  rmSync(resolved, { force: true });
}

export async function downloadAnimalCandidate(
  candidateId: string,
  dependencies: AnimalDownloadDependencies = {},
) {
  const candidate = getAnimalCandidate(candidateId);
  if (!candidate) throw new Error("动物素材候选不存在");
  if (candidate.rightsBasis === "unknown") throw new Error("未确认权利依据的素材不能下载");
  if (!["approved", "failed"].includes(candidate.status) || candidate.asset) {
    throw new Error("动物素材必须审核通过后才能下载");
  }
  updateAnimalCandidate(candidateId, { status: "downloading", lastError: "" });
  let filePath: string | undefined;
  try {
    const downloaded = await (dependencies.download ?? downloadAnimalSource)(candidate);
    filePath = downloaded.filePath;
    const media = await (dependencies.probe ?? probeMedia)(filePath);
    const sha256 = await (dependencies.hash ?? sha256File)(filePath);
    recordAnimalAsset(candidateId, { localPath: filePath, sha256, ...media });
    try {
      const thumbnailUrl = await (dependencies.thumbnail ?? createAnimalThumbnail)(candidateId, filePath);
      updateAnimalCandidate(candidateId, { thumbnailUrl });
    } catch {
      // 首帧截图失败不影响已获授权素材入库；平台封面仍可继续使用。
    }
    return getAnimalCandidate(candidateId)!;
  } catch (error) {
    if (filePath) (dependencies.remove ?? removeDownloadedFile)(filePath);
    const message = errorMessage(error);
    updateAnimalCandidate(candidateId, { status: "failed", lastError: message });
    throw new Error(message, { cause: error });
  }
}
