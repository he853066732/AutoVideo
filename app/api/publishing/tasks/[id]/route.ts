import { NextResponse } from "next/server";

import { getPublishingTask, updatePublishingTask } from "../../../../../lib/publishing/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const task = getPublishingTask(id);
  return task ? NextResponse.json(task) : NextResponse.json({ error: "发布任务不存在" }, { status: 404 });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const task = updatePublishingTask(id, await request.json());
    return task ? NextResponse.json(task) : NextResponse.json({ error: "发布任务不存在" }, { status: 404 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "更新发布任务失败" }, { status: 400 });
  }
}
