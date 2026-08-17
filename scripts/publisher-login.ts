import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

import { launchPublisherBrowser } from "../lib/browser-publish/browser-session";
import { platformPublishConfig } from "../lib/browser-publish/platform-config";
import type { PublicationPlatform } from "../lib/types";
import { requeueAwaitingLoginPublications } from "../lib/database";

const requested = process.argv[2] as PublicationPlatform | undefined;
const platforms: PublicationPlatform[] = requested
  ? [requested]
  : ["bilibili", "douyin", "wechat_channels"];
const validPlatforms = new Set<PublicationPlatform>(["bilibili", "douyin", "wechat_channels"]);

if (platforms.some((platform) => !validPlatforms.has(platform))) {
  throw new Error("平台参数仅支持 bilibili、douyin、wechat_channels");
}

const prompt = createInterface({ input: stdin, output: stdout });
try {
  for (const platform of platforms) {
    const context = await launchPublisherBrowser(platform, { headless: false });
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(platformPublishConfig[platform].publishUrl, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    await prompt.question(`请在打开的浏览器中完成 ${platform} 登录，确认进入创作者后台后按回车保存会话：`);
    await context.close();
    const resumed = requeueAwaitingLoginPublications(platform);
    console.log(`${platform} 登录会话已保存，恢复 ${resumed} 个等待登录的任务。`);
  }
} finally {
  prompt.close();
}
