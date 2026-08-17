import type { Page } from "playwright-core";

import type { PublishAdapterContext } from "../types";
import { publishWithPortal, type AdapterOptions } from "./shared";

export function publishToWechatChannels(
  page: Page,
  context: PublishAdapterContext,
  options?: AdapterOptions,
) {
  return publishWithPortal(page, "wechat_channels", context, options);
}
