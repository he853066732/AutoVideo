import {
  claimNextEmailDelivery,
  getCandidate,
  requeueFailedEmailDeliveries,
  updateEmailDelivery,
} from "../database";
import { renderCandidate } from "../renderer";
import type { Candidate } from "../types";
import {
  emailDeliveryReadiness,
  getEmailDeliveryConfig,
  type EmailDeliveryConfig,
} from "./config";
import { sendCandidateEmail, type EmailOrientation } from "./mailer";

interface EmailWorkerDependencies {
  config?: EmailDeliveryConfig;
  render?: (candidateId: string) => Promise<unknown>;
  send?: (
    candidate: Candidate,
    config: EmailDeliveryConfig,
    orientation: EmailOrientation,
  ) => Promise<string>;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function hasDualVideos(candidate: Candidate) {
  return Boolean(
    candidate.videoPath
    && candidate.screenshotPath
    && candidate.verticalVideoPath
    && candidate.verticalScreenshotPath,
  );
}

export async function runEmailDeliveryOnce(dependencies: EmailWorkerDependencies = {}) {
  const config = dependencies.config ?? getEmailDeliveryConfig();
  const readiness = emailDeliveryReadiness(config);
  if (!readiness.ready) {
    return { status: "configuration_required" as const, message: readiness.reason };
  }
  requeueFailedEmailDeliveries();
  const delivery = claimNextEmailDelivery();
  if (!delivery) return { status: "idle" as const };
  try {
    let candidate = getCandidate(delivery.candidateId);
    if (!candidate) throw new Error("候选内容不存在");
    if (!hasDualVideos(candidate)) {
      await (dependencies.render ?? renderCandidate)(candidate.id);
      candidate = getCandidate(candidate.id);
      if (!candidate || !hasDualVideos(candidate)) throw new Error("横竖双版视频生成不完整");
    }
    const send = dependencies.send ?? sendCandidateEmail;
    let landscapeMessageId = delivery.landscapeMessageId;
    let portraitMessageId = delivery.portraitMessageId;
    if (!landscapeMessageId) {
      landscapeMessageId = await send(candidate, config, "landscape");
      updateEmailDelivery(delivery.id, { landscapeMessageId });
    }
    if (!portraitMessageId) {
      portraitMessageId = await send(candidate, config, "portrait");
      updateEmailDelivery(delivery.id, { portraitMessageId });
    }
    updateEmailDelivery(delivery.id, {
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
    updateEmailDelivery(delivery.id, { status: "failed", lastError: message });
    return { status: "failed" as const, deliveryId: delivery.id, message };
  }
}
