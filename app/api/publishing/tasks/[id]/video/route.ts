import { createReadStream } from "node:fs";
import { Readable } from "node:stream";

import { resolvePublishingVideoFile } from "../../../../../../lib/publishing/video-file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const { videoPath, size } = resolvePublishingVideoFile(id);
    return new Response(Readable.toWeb(createReadStream(videoPath)) as ReadableStream, {
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(size),
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="publishing-${id}.mp4"`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "读取发布视频失败";
    return Response.json({ error: message }, { status: message === "发布任务不存在" ? 404 : 400 });
  }
}
