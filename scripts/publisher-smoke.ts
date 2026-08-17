import { launchPublisherBrowser } from "../lib/browser-publish/browser-session";
import { platformPublishConfig } from "../lib/browser-publish/platform-config";
import type { PublicationPlatform } from "../lib/types";

const platforms: PublicationPlatform[] = ["bilibili", "douyin", "wechat_channels"];
let failed = false;

for (const platform of platforms) {
  try {
    const context = await launchPublisherBrowser(platform, { headless: true });
    try {
      const page = context.pages()[0] ?? await context.newPage();
      const response = await page.goto(platformPublishConfig[platform].publishUrl, {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      console.log(JSON.stringify({
        platform,
        httpStatus: response?.status(),
        finalUrl: page.url(),
        title: await page.title(),
      }));
    } finally {
      await context.close();
    }
  } catch (error) {
    failed = true;
    console.error(platform, error);
  }
}

if (failed) process.exitCode = 1;
