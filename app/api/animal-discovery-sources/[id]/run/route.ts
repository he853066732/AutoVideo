import { NextResponse } from "next/server";

import { animalApiError } from "../../../../../lib/animal-video/contracts";
import { runAnimalDiscoverySource } from "../../../../../lib/animal-video/discovery/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return NextResponse.json({ run: await runAnimalDiscoverySource(id) });
  } catch (error) {
    const failure = animalApiError(error, 500);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
