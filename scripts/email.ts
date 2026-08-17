import { runEmailAutomationCycle } from "../lib/email-delivery/automation";
import { emailDeliveryReadiness, getEmailDeliveryConfig } from "../lib/email-delivery/config";
import { runEmailDeliveryOnce } from "../lib/email-delivery/worker";

const argumentsSet = new Set(process.argv.slice(2));
const config = getEmailDeliveryConfig();

if (argumentsSet.has("--dry-run")) {
  const safeConfig = { ...config, authCode: undefined };
  console.log(JSON.stringify({
    config: safeConfig,
    readiness: emailDeliveryReadiness(config),
  }, null, 2));
} else if (argumentsSet.has("--cycle")) {
  console.log(await runEmailAutomationCycle({ config }));
} else {
  console.log(await runEmailDeliveryOnce({ config }));
}
