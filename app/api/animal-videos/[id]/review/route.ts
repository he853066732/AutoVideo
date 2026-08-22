import { NextResponse } from "next/server";

import {
  animalApiError,
  parseAnimalReviewPayload,
} from "../../../../../lib/animal-video/contracts";
import { reviewAnimalCandidate } from "../../../../../lib/animal-video/repository";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { action } = parseAnimalReviewPayload(await request.json());
    return NextResponse.json({ candidate: reviewAnimalCandidate(id, action) });
  } catch (error) {
    const failure = animalApiError(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}

