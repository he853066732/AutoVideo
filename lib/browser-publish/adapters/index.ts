import type { Page } from "playwright-core";

import type { PublicationPlatform } from "../../types";
import type { PublishAdapterContext } from "../types";
import { publishToBilibili } from "./bilibili";
import { publishToDouyin } from "./douyin";
import type { AdapterOptions } from "./shared";
import { publishToWechatChannels } from "./wechat-channels";

export function publishWithPlatformAdapter(
  platform: PublicationPlatform,
  page: Page,
  context: PublishAdapterContext,
  options?: AdapterOptions,
) {
  if (platform === "bilibili") return publishToBilibili(page, context, options);
  if (platform === "douyin") return publishToDouyin(page, context, options);
  return publishToWechatChannels(page, context, options);
}
