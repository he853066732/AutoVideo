import { NextResponse } from "next/server";

import { createPublishingTask, listPublishingTasks } from "../../../../lib/publishing/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ tasks: listPublishingTasks() });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    return NextResponse.json(createPublishingTask(body), { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "创建发布任务失败" }, { status: 400 });
  }
}
