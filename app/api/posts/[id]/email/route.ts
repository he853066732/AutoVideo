import { NextResponse } from "next/server";

import {
  getCandidate,
  listEmailDeliveriesForCandidate,
  queueEmailDelivery,
} from "../../../../../lib/database";
import {
  emailDeliveryReadiness,
  getEmailDeliveryConfig,
} from "../../../../../lib/email-delivery/config";
import { runEmailDeliveryOnce } from "../../../../../lib/email-delivery/worker";

export const runtime = "nodejs";
export const maxDuration = 360;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const candidate = getCandidate(id);
  if (!candidate) return NextResponse.json({ error: "候选内容不存在" }, { status: 404 });
  if (candidate.platform !== "ptt" || candidate.isDemo) {
    return NextResponse.json({ error: "邮件投递只允许真实 PTT 内容" }, { status: 409 });
  }
  if (candidate.status === "emailed") {
    return NextResponse.json({ ok: true, alreadySent: true });
  }
  if (candidate.status !== "rendered") {
    return NextResponse.json({ error: "请先生成并检查横竖双版视频" }, { status: 409 });
  }
  const config = getEmailDeliveryConfig();
  const readiness = emailDeliveryReadiness(config);
  if (!readiness.ready) {
    return NextResponse.json({ error: readiness.reason }, { status: 409 });
  }
  const queued = queueEmailDelivery(id, config.recipient);
  if (!queued) {
    const existing = listEmailDeliveriesForCandidate(id)[0];
    return NextResponse.json({ ok: true, queued: false, delivery: existing });
  }
  const delivery = await runEmailDeliveryOnce({ config });
  if (delivery.status === "failed") {
    return NextResponse.json({ error: delivery.message, delivery }, { status: 502 });
  }
  return NextResponse.json({ ok: true, queued: true, delivery });
}
