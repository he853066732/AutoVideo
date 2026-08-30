import { NextResponse } from "next/server";

import { claimNextPublishingTask } from "../../../../../lib/publishing/repository";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const task = claimNextPublishingTask(body.deviceId, body.platform, body.videoPath);
    return task ? NextResponse.json(task) : new NextResponse(null, { status: 204 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "领取发布任务失败" }, { status: 400 });
  }
}
