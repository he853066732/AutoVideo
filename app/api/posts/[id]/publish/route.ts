import { NextResponse } from "next/server";

import { getCandidate, queuePublications } from "../../../../../lib/database";
import { createUploadBundle } from "../../../../../lib/publishers";
import { isContentSourceEnabled } from "../../../../../lib/source-policy";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const candidate = getCandidate(id);
  if (!candidate) return NextResponse.json({ error: "候选内容不存在" }, { status: 404 });
  if (!isContentSourceEnabled(candidate.platform)) {
    return NextResponse.json({ error: "X 平台当前已阻断，只允许发布 PTT 内容" }, { status: 409 });
  }
  if (candidate.status !== "rendered") {
    return NextResponse.json({ error: "请先生成并检查视频" }, { status: 409 });
  }
  if (!candidate.verticalVideoPath || !candidate.verticalScreenshotPath) {
    return NextResponse.json({ error: "请先补生成横竖双版视频" }, { status: 409 });
  }
  const bundlePath = createUploadBundle(id);
  queuePublications(id, bundlePath);
  return NextResponse.json({ ok: true, bundlePath });
}
