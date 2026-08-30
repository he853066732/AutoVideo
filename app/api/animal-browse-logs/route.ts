import { NextResponse } from "next/server";
import { listBrowseLogs } from "../../../lib/animal-video/browse-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
  if (!Number.isSafeInteger(page) || page < 1) return NextResponse.json({ error: "页码必须为正整数" }, { status: 400 });
  return NextResponse.json(listBrowseLogs(page), { headers: { "Cache-Control": "no-store" } });
}
