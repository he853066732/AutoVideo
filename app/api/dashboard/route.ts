import { NextResponse } from "next/server";

import { getDashboardSnapshot } from "../../../lib/database";
import { ensureDemoData } from "../../../lib/seed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  ensureDemoData();
  return NextResponse.json(getDashboardSnapshot());
}
