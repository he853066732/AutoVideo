import { NextResponse } from "next/server";

import { animalApiError } from "../../../lib/animal-video/contracts";
import { createAnimalAutoCompilation } from "../../../lib/animal-video/auto-compilation";
import { renderAnimalProject } from "../../../lib/animal-video/renderer";

export const runtime = "nodejs";
export const maxDuration = 360;

export async function POST(request: Request) {
  try {
    const payload = await request.json() as Record<string, unknown>;
    const targetCount = Number(payload.targetCount ?? 3);
    const clipDurationSeconds = Number(payload.clipDurationSeconds ?? 8);
    const title = typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : `TikTok 自动合辑 ${new Date().toLocaleDateString("zh-CN")}`;
    const project = createAnimalAutoCompilation({ title, targetCount, clipDurationSeconds });
    if (!project) {
      return NextResponse.json(
        { error: `素材库不足：需要 ${targetCount} 条已下载且授权明确的素材` },
        { status: 409 },
      );
    }
    return NextResponse.json({ project: await renderAnimalProject(project.id) }, { status: 201 });
  } catch (error) {
    const failure = animalApiError(error, 500);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
