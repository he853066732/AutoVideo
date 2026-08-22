import {
  emailDeliveryReadiness,
  getEmailDeliveryConfig,
  type EmailDeliveryConfig,
} from "../email-delivery/config";
import {
  sendAnimalProjectEmail,
  type AnimalEmailOrientation,
} from "./email";
import {
  claimNextAnimalEmailDelivery,
  getAnimalEditProject,
  updateAnimalEmailDelivery,
} from "./repository";
import type { AnimalEditProject } from "./types";

interface AnimalEmailWorkerDependencies {
  config?: EmailDeliveryConfig;
  send?: (
    project: AnimalEditProject,
    config: EmailDeliveryConfig,
    orientation: AnimalEmailOrientation,
  ) => Promise<string>;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function runAnimalEmailDeliveryOnce(
  dependencies: AnimalEmailWorkerDependencies = {},
) {
  const config = dependencies.config ?? getEmailDeliveryConfig();
  const readiness = emailDeliveryReadiness(config);
  if (!readiness.ready) {
    return { status: "configuration_required" as const, message: readiness.reason };
  }
  const delivery = claimNextAnimalEmailDelivery();
  if (!delivery) return { status: "idle" as const };
  try {
    const project = getAnimalEditProject(delivery.projectId);
    if (!project) throw new Error("动物剪辑项目不存在");
    const send = dependencies.send ?? sendAnimalProjectEmail;
    let landscapeMessageId = delivery.landscapeMessageId;
    let portraitMessageId = delivery.portraitMessageId;
    if (!landscapeMessageId) {
      landscapeMessageId = await send(project, config, "landscape");
      updateAnimalEmailDelivery(delivery.id, { landscapeMessageId });
    }
    if (!portraitMessageId) {
      portraitMessageId = await send(project, config, "portrait");
      updateAnimalEmailDelivery(delivery.id, { portraitMessageId });
    }
    updateAnimalEmailDelivery(delivery.id, {
      status: "sent",
      sentAt: new Date().toISOString(),
      lastError: "",
    });
    return {
      status: "sent" as const,
      deliveryId: delivery.id,
      messageIds: [landscapeMessageId, portraitMessageId],
    };
  } catch (error) {
    const message = errorMessage(error);
    updateAnimalEmailDelivery(delivery.id, { status: "failed", lastError: message });
    return { status: "failed" as const, deliveryId: delivery.id, message };
  }
}
