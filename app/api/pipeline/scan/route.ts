import { NextRequest, NextResponse } from "next/server";

import { getDashboardSnapshot } from "../../../../lib/database";
import { runScan } from "../../../../lib/pipeline";
import { ensureDemoData } from "../../../../lib/seed";
import { enabledContentSources } from "../../../../lib/source-policy";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  ensureDemoData();
  const body = (await request.json().catch(() => ({}))) as { sources?: Array<"x" | "ptt"> };
  const result = await runScan(body.sources ?? enabledContentSources());
  return NextResponse.json({ result, dashboard: getDashboardSnapshot() });
}
