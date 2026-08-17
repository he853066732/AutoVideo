import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { chromium, type BrowserContext } from "playwright-core";

import type { PublicationPlatform } from "../types";

const windowsBrowserCandidates = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

export function publisherProfilePath(platform: PublicationPlatform) {
  return path.join(process.cwd(), "data", "browser-profiles", platform);
}

export function resolveBrowserExecutable(options: { requireExists?: boolean } = {}) {
  const requireExists = options.requireExists ?? true;
  const configured = process.env.PUBLISH_BROWSER_PATH;
  if (configured) {
    const resolved = path.resolve(configured);
    if (!requireExists || existsSync(resolved)) return resolved;
    throw new Error(`PUBLISH_BROWSER_PATH 指向的浏览器不存在：${resolved}`);
  }
  const executable = windowsBrowserCandidates.find((candidate) => existsSync(candidate));
  if (executable) return executable;
  if (!requireExists) return windowsBrowserCandidates[0];
  throw new Error("没有找到 Chrome 或 Edge，请通过 PUBLISH_BROWSER_PATH 配置浏览器路径");
}

export function publisherBrowserArguments() {
  return ["--start-maximized", "--disable-notifications"];
}

export async function launchPublisherBrowser(
  platform: PublicationPlatform,
  options: { headless?: boolean } = {},
): Promise<BrowserContext> {
  const profileDir = publisherProfilePath(platform);
  mkdirSync(profileDir, { recursive: true });
  return chromium.launchPersistentContext(profileDir, {
    executablePath: resolveBrowserExecutable(),
    headless: options.headless ?? process.env.PUBLISH_HEADLESS === "1",
    viewport: null,
    acceptDownloads: true,
    args: publisherBrowserArguments(),
  });
}
