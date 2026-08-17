import { NextResponse } from "next/server";

import { getCandidate, updateCandidate } from "../../../../../lib/database";
import { renderCandidate } from "../../../../../lib/renderer";
import { isContentSourceEnabled } from "../../../../../lib/source-policy";

export const runtime = "nodejs";
export const maxDuration = 360;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const candidate = getCandidate(id);
  if (!candidate) return NextResponse.json({ error: "候选内容不存在" }, { status: 404 });
  if (!isContentSourceEnabled(candidate.platform)) {
    return NextResponse.json({ error: "X 平台当前已阻断，只允许处理 PTT 内容" }, { status: 409 });
  }
  if (["rejected", "publishing", "published"].includes(candidate.status)) {
    return NextResponse.json({ error: "当前状态不能生成视频" }, { status: 409 });
  }
  if (candidate.status === "review_pending") updateCandidate(id, { status: "approved" });
  try {
    const result = await renderCandidate(id);
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    updateCandidate(id, { status: "approved" });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "视频生成失败" },
      { status: 500 },
    );
  }
}
