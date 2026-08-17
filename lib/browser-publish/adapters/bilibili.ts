import type { Page } from "playwright-core";

import type { PublishAdapterContext } from "../types";
import { publishWithPortal, type AdapterOptions } from "./shared";

export function publishToBilibili(
  page: Page,
  context: PublishAdapterContext,
  options?: AdapterOptions,
) {
  return publishWithPortal(page, "bilibili", context, options);
}
