import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { runCommand, type CommandResult } from "./command";
import type { DiscoveryResult } from "./discovery/types";

export interface AnimalVisionInput {
  sourceUrl: string;
  thumbnailUrl: string;
}

export interface AnimalVisionClassification {
  sourceUrl: string;
  realCatScore: number;
  animationScore: number;
}

export interface AnimalVisionDependencies {
  classify?: (inputs: AnimalVisionInput[]) => Promise<AnimalVisionClassification[]>;
}

export interface AnimalVisionRuntimeDependencies {
  fetch?: typeof globalThis.fetch;
  execute?: (command: string, args: string[]) => Promise<CommandResult>;
  temporaryRoot?: string;
  pythonPath?: string;
}

function visionRuntimeRoot() {
  return path.join(process.cwd(), "data", "animal-vision");
}

function visionPythonPath() {
  const configured = process.env.ANIMAL_VISION_PYTHON_PATH?.trim();
  if (configured) return configured;
  const executable = process.platform === "win32" ? "python.exe" : "python";
  return path.join(visionRuntimeRoot(), ".venv", process.platform === "win32" ? "Scripts" : "bin", executable);
}

function extensionForPreview(url: string, contentType: string | null) {
  if (contentType?.includes("png")) return ".png";
  if (contentType?.includes("webp")) return ".webp";
  const extension = path.extname(new URL(url).pathname).toLowerCase();
  return [".jpg", ".jpeg", ".png", ".webp"].includes(extension) ? extension : ".jpg";
}

function localDiscoveryPreviewPath(url: string) {
  const prefix = "/generated/animal/discovery-previews/";
  if (!url.startsWith(prefix)) return undefined;
  const root = path.resolve(process.cwd(), "public", "generated", "animal", "discovery-previews");
  const resolved = path.resolve(root, url.slice(prefix.length));
  if (!resolved.startsWith(`${root}${path.sep}`) || !existsSync(resolved)) return undefined;
  return resolved;
}

export async function classifyAnimalPreviewImages(
  inputs: AnimalVisionInput[],
  dependencies: AnimalVisionRuntimeDependencies = {},
): Promise<AnimalVisionClassification[]> {
  if (inputs.length === 0) return [];
  const root = dependencies.temporaryRoot ?? path.join(visionRuntimeRoot(), "work");
  mkdirSync(root, { recursive: true });
  const workDirectory = mkdtempSync(path.join(root, "preview-"));
  try {
    const fetcher = dependencies.fetch ?? globalThis.fetch;
    const files = await Promise.all(inputs.map(async (input, index) => {
      const localPreview = localDiscoveryPreviewPath(input.thumbnailUrl);
      const extension = localPreview ? path.extname(localPreview) || ".jpg" : undefined;
      const filePath = path.join(workDirectory, `${index}${extension ?? extensionForPreview(input.thumbnailUrl, null)}`);
      if (localPreview) {
        copyFileSync(localPreview, filePath);
        return filePath;
      }
      const response = await fetcher(input.thumbnailUrl, {
        headers: { accept: "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`无法下载候选封面：${response.status}`);
      const contentType = response.headers.get("content-type");
      if (contentType && !contentType.startsWith("image/")) throw new Error("候选封面不是图像文件");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > 12 * 1024 * 1024) throw new Error("候选封面大小无效");
      const networkFilePath = path.join(workDirectory, `${index}${extensionForPreview(input.thumbnailUrl, contentType)}`);
      writeFileSync(networkFilePath, bytes);
      return networkFilePath;
    }));
    const python = dependencies.pythonPath ?? visionPythonPath();
    if (!dependencies.pythonPath && !existsSync(python)) {
      throw new Error("本地猫咪视觉模型尚未安装，请先运行 scripts/setup-animal-vision.ps1");
    }
    const script = path.join(process.cwd(), "scripts", "animal-vision-classify.py");
    const response = await (dependencies.execute ?? runCommand)(python, [script, ...files]);
    const verdicts = JSON.parse(response.stdout) as Array<{ realCatScore?: unknown; animationScore?: unknown }>;
    if (!Array.isArray(verdicts) || verdicts.length !== inputs.length) throw new Error("本地视觉模型返回格式无效");
    return inputs.map((input, index) => {
      const verdict = verdicts[index];
      const realCatScore = Number(verdict?.realCatScore);
      const animationScore = Number(verdict?.animationScore);
      if (!Number.isFinite(realCatScore) || !Number.isFinite(animationScore)) {
        throw new Error("本地视觉模型未返回有效置信度");
      }
      return { sourceUrl: input.sourceUrl, realCatScore, animationScore };
    });
  } finally {
    rmSync(workDirectory, { recursive: true, force: true });
  }
}

export async function filterAnimalVideosByVision(
  result: DiscoveryResult,
  dependencies: AnimalVisionDependencies = {},
): Promise<DiscoveryResult> {
  const inputs = result.items.flatMap((item) => item.thumbnailUrl
    ? [{ sourceUrl: item.sourceUrl, thumbnailUrl: item.thumbnailUrl }]
    : []);
  if (inputs.length === 0) return { ...result, items: [] };
  const classifications = await (dependencies.classify ?? classifyAnimalPreviewImages)(inputs);
  const scores = new Map(classifications.map((item) => [item.sourceUrl, item]));
  return {
    ...result,
    items: result.items.flatMap((item) => {
      if (!item.thumbnailUrl) return [];
      const classification = scores.get(item.sourceUrl);
      if (!classification || classification.realCatScore < 0.25) {
        return [];
      }
      return [{ ...item, discoveryScore: Math.round(classification.realCatScore * 100) }];
    }),
  };
}
