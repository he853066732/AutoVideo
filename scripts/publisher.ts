import {
  runPublisherOnce,
  runPublisherWorker,
  validatePublisherSetup,
} from "../lib/browser-publish/worker";

const argumentsSet = new Set(process.argv.slice(2));

if (argumentsSet.has("--dry-run")) {
  console.log(JSON.stringify(validatePublisherSetup(), null, 2));
} else if (argumentsSet.has("--once")) {
  console.log(await runPublisherOnce());
} else {
  await runPublisherWorker();
}
