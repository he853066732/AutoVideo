import { NextResponse } from "next/server";

import { getAnimalDashboardSnapshot } from "../../../lib/animal-video/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getAnimalDashboardSnapshot());
}
