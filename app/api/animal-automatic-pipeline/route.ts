import { NextResponse } from "next/server";
import { animalApiError } from "../../../lib/animal-video/contracts";
import { getAutomaticPipelineState, startAutomaticPipeline, stopAutomaticPipeline } from "../../../lib/animal-video/automatic-pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() { return NextResponse.json({ pipeline: getAutomaticPipelineState() }); }
export async function POST(request: Request) {
  try {
    const payload = await request.json() as Record<string, unknown>;
    return NextResponse.json({ pipeline: startAutomaticPipeline({ sourceId: String(payload.sourceId ?? "") }) }, { status: 202 });
  } catch (error) {
    const failure = animalApiError(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
export async function DELETE() { return NextResponse.json({ pipeline: stopAutomaticPipeline() }); }
