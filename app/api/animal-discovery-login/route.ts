import { NextResponse } from "next/server";

import { animalApiError, parseAnimalDiscoveryLoginPayload } from "../../../lib/animal-video/contracts";
import { openDiscoveryLoginBrowser } from "../../../lib/animal-video/discovery/browser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { platform } = parseAnimalDiscoveryLoginPayload(await request.json());
    const result = openDiscoveryLoginBrowser(platform);
    return NextResponse.json({ platform, ...result });
  } catch (error) {
    const failure = animalApiError(error, 500);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
