import { NextRequest, NextResponse } from "next/server";

import { getCandidate, updateCandidate } from "../../../../../lib/database";
import { isContentSourceEnabled } from "../../../../../lib/source-policy";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const candidate = getCandidate(id);
  if (!candidate) return NextResponse.json({ error: "候选内容不存在" }, { status: 404 });
  if (!isContentSourceEnabled(candidate.platform)) {
    return NextResponse.json({ error: "X 平台当前已阻断，只允许审核 PTT 内容" }, { status: 409 });
  }
  const body = (await request.json()) as { action?: "approve" | "reject" };
  if (body.action !== "approve" && body.action !== "reject") {
    return NextResponse.json({ error: "审核动作无效" }, { status: 400 });
  }
  updateCandidate(id, { status: body.action === "approve" ? "approved" : "rejected" });
  return NextResponse.json({ ok: true });
}
