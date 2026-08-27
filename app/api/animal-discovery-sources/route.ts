import { NextResponse } from "next/server";

import { animalApiError, parseAnimalDiscoverySourcePayload } from "../../../lib/animal-video/contracts";
import {
  createAnimalDiscoverySource,
  listAnimalDiscoveryRuns,
  listAnimalDiscoverySources,
} from "../../../lib/animal-video/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const sources = listAnimalDiscoverySources().filter((source) => (
    source.platform === "tiktok" && source.kind === "recommendation"
  ));
  const sourceIds = new Set(sources.map((source) => source.id));
  return NextResponse.json({
    sources,
    runs: listAnimalDiscoveryRuns().filter((run) => sourceIds.has(run.sourceId)),
  });
}

export async function POST(request: Request) {
  try {
    const input = parseAnimalDiscoverySourcePayload(await request.json());
    if (input.platform !== "tiktok" || input.kind !== "recommendation") {
      throw new Error("当前只支持 TikTok 推荐流来源");
    }
    const source = createAnimalDiscoverySource(input);
    return NextResponse.json({ source }, { status: 201 });
  } catch (error) {
    const failure = animalApiError(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
