import path from "node:path";

import type { AnimalEditProject } from "./types";

export type AnimalRenderOrientation = "landscape" | "portrait";

const LAYOUTS = {
  landscape: { width: 1920, height: 1080 },
  portrait: { width: 1080, height: 1920 },
} as const;

export interface AnimalRenderPlan {
  width: number;
  height: number;
  durationSeconds: number;
  filterComplex: string;
  args: string[];
}

function numberText(value: number) {
  return Number(value.toFixed(3)).toString();
}

export function buildAnimalRenderPlan(
  project: AnimalEditProject,
  orientation: AnimalRenderOrientation,
  outputPath: string,
): AnimalRenderPlan {
  if (project.items.length < 1 || project.items.length > 5) {
    throw new Error("剪辑项目必须包含一到五段素材");
  }
  const { width, height } = LAYOUTS[orientation];
  const args = ["-y"];
  const filters: string[] = [];
  let durationSeconds = 0;

  for (const [index, item] of project.items.entries()) {
    if (!item.asset) throw new Error(`第 ${index + 1} 段缺少本地素材`);
    const duration = item.outSeconds - item.inSeconds;
    if (!(duration >= 1)) throw new Error(`第 ${index + 1} 段时长不足一秒`);
    durationSeconds += duration;
    args.push(
      "-ss",
      numberText(item.inSeconds),
      "-t",
      numberText(duration),
      "-i",
      path.resolve(/* turbopackIgnore: true */ process.cwd(), item.asset.localPath),
    );
    filters.push(
      `[${index}:v]fps=30,trim=duration=${numberText(duration)},setpts=PTS-STARTPTS,split=2[bg${index}][fg${index}]`,
      `[bg${index}]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=20:2[bgfit${index}]`,
      `[fg${index}]scale=${width}:${height}:force_original_aspect_ratio=decrease,setsar=1[fgfit${index}]`,
      `[bgfit${index}][fgfit${index}]overlay=(W-w)/2:(H-h)/2,format=yuv420p,setsar=1[v${index}]`,
    );
    if (item.asset.hasAudio) {
      filters.push(
        `[${index}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,loudnorm=I=-16:TP=-1.5:LRA=11,atrim=duration=${numberText(duration)},asetpts=PTS-STARTPTS[a${index}]`,
      );
    } else {
      filters.push(
        `anullsrc=r=48000:cl=stereo,atrim=duration=${numberText(duration)},asetpts=PTS-STARTPTS[a${index}]`,
      );
    }
  }
  const concatInputs = project.items.map((_, index) => `[v${index}][a${index}]`).join("");
  filters.push(`${concatInputs}concat=n=${project.items.length}:v=1:a=1[outv][outa]`);
  const filterComplex = filters.join(";");
  args.push(
    "-filter_complex",
    filterComplex,
    "-map",
    "[outv]",
    "-map",
    "[outa]",
    "-t",
    numberText(durationSeconds),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "20",
    "-r",
    "30",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-ar",
    "48000",
    "-movflags",
    "+faststart",
    outputPath,
  );
  return { width, height, durationSeconds, filterComplex, args };
}
