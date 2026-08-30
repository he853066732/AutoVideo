import { NextResponse } from "next/server";

import { animalApiError } from "../../../lib/animal-video/contracts";
import { runAnimalAutoCompilation } from "../../../lib/animal-video/auto-compilation";

export const runtime = "nodejs";
export const maxDuration = 360;

export async function POST(request: Request) {
  try {
    const payload = await request.json() as Record<string, unknown>;
    const targetCount = Number(payload.targetCount ?? 3);
    const title = typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : `TikTok 自动合辑 ${new Date().toLocaleDateString("zh-CN")}`;
    const project = await runAnimalAutoCompilation({ title, targetCount });
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    const failure = animalApiError(error, 500);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
