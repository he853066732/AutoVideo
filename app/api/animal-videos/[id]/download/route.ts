import { NextResponse } from "next/server";

import { animalApiError } from "../../../../../lib/animal-video/contracts";
import { downloadAnimalCandidate } from "../../../../../lib/animal-video/download-worker";

export const runtime = "nodejs";
export const maxDuration = 360;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    return NextResponse.json({ candidate: await downloadAnimalCandidate(id) });
  } catch (error) {
    const failure = animalApiError(error, 500);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}

