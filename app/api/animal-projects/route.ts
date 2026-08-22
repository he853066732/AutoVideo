import { NextResponse } from "next/server";

import {
  animalApiError,
  parseAnimalProjectPayload,
} from "../../../lib/animal-video/contracts";
import {
  createAnimalEditProject,
  getAnimalDashboardSnapshot,
} from "../../../lib/animal-video/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = getAnimalDashboardSnapshot();
  return NextResponse.json({
    projects: snapshot.projects,
    emailDeliveries: snapshot.emailDeliveries,
  });
}

export async function POST(request: Request) {
  try {
    const input = parseAnimalProjectPayload(await request.json());
    return NextResponse.json({ project: createAnimalEditProject(input) }, { status: 201 });
  } catch (error) {
    const failure = animalApiError(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}

