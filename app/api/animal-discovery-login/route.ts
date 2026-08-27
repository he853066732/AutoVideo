import { NextResponse } from "next/server";

import { animalApiError } from "../../../lib/animal-video/contracts";
import { openTikTokLoginBrowser } from "../../../lib/animal-video/discovery/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { platform?: unknown };
    if (payload.platform !== "tiktok") throw new Error("当前只支持 TikTok 登录浏览器");
    return NextResponse.json({ platform: "tiktok", ...openTikTokLoginBrowser() });
  } catch (error) {
    const failure = animalApiError(error, 500);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
