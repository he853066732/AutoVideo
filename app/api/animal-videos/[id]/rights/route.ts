import { NextResponse } from "next/server";

import { animalApiError, parseAnimalRightsPayload } from "../../../../../lib/animal-video/contracts";
import { updateAnimalCandidateRights } from "../../../../../lib/animal-video/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return NextResponse.json({ candidate: updateAnimalCandidateRights(id, parseAnimalRightsPayload(await request.json())) });
  } catch (error) {
    const failure = animalApiError(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
