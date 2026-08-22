import { NextResponse } from "next/server";

import { animalApiError } from "../../../../../lib/animal-video/contracts";
import { runAnimalEmailDeliveryOnce } from "../../../../../lib/animal-video/email-worker";
import {
  emailDeliveryReadiness,
  getEmailDeliveryConfig,
} from "../../../../../lib/email-delivery/config";
import {
  getAnimalDashboardSnapshot,
  getAnimalEditProject,
  queueAnimalEmailDelivery,
} from "../../../../../lib/animal-video/repository";

export const runtime = "nodejs";
export const maxDuration = 360;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const project = getAnimalEditProject(id);
    if (!project) throw new Error("动物剪辑项目不存在");
    if (project.status === "emailed") {
      return NextResponse.json({ ok: true, alreadySent: true });
    }
    const config = getEmailDeliveryConfig();
    const readiness = emailDeliveryReadiness(config);
    if (!readiness.ready) {
      return NextResponse.json({ error: readiness.reason }, { status: 409 });
    }
    const queued = queueAnimalEmailDelivery(id, config.recipient);
    const delivery = await runAnimalEmailDeliveryOnce({ config });
    if (delivery.status === "failed") {
      return NextResponse.json({ error: delivery.message, delivery }, { status: 502 });
    }
    const stored = getAnimalDashboardSnapshot().emailDeliveries
      .find((item) => item.projectId === id);
    return NextResponse.json({ ok: true, queued, delivery, stored });
  } catch (error) {
    const failure = animalApiError(error, 500);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
