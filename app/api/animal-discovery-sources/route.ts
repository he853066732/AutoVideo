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
  return NextResponse.json({ sources: listAnimalDiscoverySources(), runs: listAnimalDiscoveryRuns() });
}

export async function POST(request: Request) {
  try {
    const source = createAnimalDiscoverySource(parseAnimalDiscoverySourcePayload(await request.json()));
    return NextResponse.json({ source }, { status: 201 });
  } catch (error) {
    const failure = animalApiError(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
