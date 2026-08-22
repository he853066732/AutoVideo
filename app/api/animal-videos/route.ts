import { NextResponse } from "next/server";

import {
  animalApiError,
  parseAnimalImportPayload,
} from "../../../lib/animal-video/contracts";
import {
  getAnimalDashboardSnapshot,
  importAnimalCandidate,
} from "../../../lib/animal-video/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getAnimalDashboardSnapshot());
}

export async function POST(request: Request) {
  try {
    const input = parseAnimalImportPayload(await request.json());
    const result = importAnimalCandidate(input);
    return NextResponse.json(result, { status: result.inserted ? 201 : 200 });
  } catch (error) {
    const failure = animalApiError(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}

