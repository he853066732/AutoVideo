import { findTopPttCandidateByIds, queueEmailDelivery } from "../database";
import { runScan, type ScanResult } from "../pipeline";
import type { Candidate } from "../types";
import {
  emailDeliveryReadiness,
  getEmailDeliveryConfig,
  type EmailDeliveryConfig,
} from "./config";
import { runEmailDeliveryOnce } from "./worker";

interface EmailAutomationDependencies {
  config?: EmailDeliveryConfig;
  scan?: () => Promise<ScanResult>;
  deliver?: () => Promise<unknown>;
}

export async function runEmailAutomationCycle(dependencies: EmailAutomationDependencies = {}) {
  const scan = await (dependencies.scan ?? (() => runScan(["ptt"])))();
  const config = dependencies.config ?? getEmailDeliveryConfig();
  const readiness = emailDeliveryReadiness(config);
  if (!readiness.ready) {
    return {
      status: "configuration_required" as const,
      message: readiness.reason,
      scan,
      queuedCandidate: undefined as Candidate | undefined,
    };
  }
  const candidate = findTopPttCandidateByIds(scan.eligibleCandidateIds);
  if (candidate) queueEmailDelivery(candidate.id, config.recipient);
  const delivery = await (dependencies.deliver ?? (() => runEmailDeliveryOnce({ config })))();
  return {
    status: "completed" as const,
    scan,
    queuedCandidate: candidate,
    delivery,
  };
}
