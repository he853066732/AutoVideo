import { NextResponse } from "next/server";
import { getBrowseLog } from "../../../../lib/animal-video/browse-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const log = getBrowseLog(id);
  return log ? NextResponse.json({ log }, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.json({ error: "日志不存在" }, { status: 404 });
}
