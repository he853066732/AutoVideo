import { mkdirSync } from "node:fs";
import path from "node:path";

import { chromium } from "playwright-core";

import { resolveBrowserExecutable } from "../../browser-publish/browser-session";
import { isAnimalShortSourceUrl, parseAnimalSourceUrl } from "../source-url";
import type { AnimalDiscoverySource } from "../types";
import {
  DiscoveryActionRequiredError,
  type DiscoveryPageSnapshot,
  type DiscoveryResult,
} from "./types";

export interface BrowserDiscoveryDependencies {
  loadPage?: (url: string) => Promise<DiscoveryPageSnapshot>;
  resolveUrl?: (url: string) => Promise<string>;
}

export function discoveryProfilePath(platform: AnimalDiscoverySource["platform"]) {
  return path.join(process.cwd(), "data", "discovery-browser-profiles", platform);
}

export function browserDiscoveryUrl(source: AnimalDiscoverySource) {
  if (source.kind === "creator") return source.queryOrUrl;
  const query = encodeURIComponent(source.queryOrUrl);
  if (source.platform === "tiktok") return `https://www.tiktok.com/search?q=${query}`;
  if (source.platform === "douyin") return `https://www.douyin.com/search/${query}`;
  if (source.platform === "xiaohongshu") return `https://www.xiaohongshu.com/search_result?keyword=${query}`;
  throw new Error("浏览器发现不支持 YouTube");
}

function requiresHumanAction(snapshot: DiscoveryPageSnapshot) {
  const text = `${snapshot.title} ${snapshot.links.map((link) => link.text).join(" ")}`.toLowerCase();
  return snapshot.antiAutomationDetected || /captcha|验证|安全验证|滑块|登录后/.test(text);
}

async function loadBrowserPage(url: string, platform: AnimalDiscoverySource["platform"]): Promise<DiscoveryPageSnapshot> {
  const profileDir = discoveryProfilePath(platform);
  mkdirSync(profileDir, { recursive: true });
  const context = await chromium.launchPersistentContext(profileDir, {
    executablePath: resolveBrowserExecutable(),
    headless: process.env.DISCOVERY_HEADLESS === "1",
    viewport: null,
    args: ["--start-maximized", "--disable-notifications"],
  });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForTimeout(1_000);
    return await page.evaluate(() => ({
      title: document.title,
      antiAutomationDetected: /captcha|验证|安全验证|滑块/.test(document.body.innerText.toLowerCase()),
      links: Array.from(document.querySelectorAll("a[href]")).slice(0, 200).map((anchor) => {
        const element = anchor as HTMLAnchorElement;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          href: element.href,
          text: (element.innerText || element.getAttribute("aria-label") || "").trim(),
          visible: style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0,
        };
      }),
    }));
  } finally {
    await context.close();
  }
}

async function resolveBrowserUrl(url: string, platform: AnimalDiscoverySource["platform"]) {
  const profileDir = discoveryProfilePath(platform);
  mkdirSync(profileDir, { recursive: true });
  const context = await chromium.launchPersistentContext(profileDir, {
    executablePath: resolveBrowserExecutable(),
    headless: process.env.DISCOVERY_HEADLESS === "1",
    viewport: null,
    args: ["--start-maximized", "--disable-notifications"],
  });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
    return page.url();
  } finally {
    await context.close();
  }
}

export async function discoverBrowserVideos(
  source: AnimalDiscoverySource,
  dependencies: BrowserDiscoveryDependencies = {},
): Promise<DiscoveryResult> {
  if (source.platform === "youtube") throw new Error("YouTube 必须使用官方搜索接口");
  const url = browserDiscoveryUrl(source);
  const snapshot = await (dependencies.loadPage ?? ((value: string) => loadBrowserPage(value, source.platform)))(url);
  if (requiresHumanAction(snapshot)) throw new DiscoveryActionRequiredError("页面需要登录或安全验证，请在发现浏览器中处理后再试");
  const seen = new Set<string>();
  const items = [] as DiscoveryResult["items"];
  for (const link of snapshot.links) {
    if (!link.visible || !link.text.trim()) continue;
    try {
      const resolvedUrl = isAnimalShortSourceUrl(link.href)
        ? await (dependencies.resolveUrl ?? ((value: string) => resolveBrowserUrl(value, source.platform)))(link.href)
        : link.href;
      const parsed = parseAnimalSourceUrl(resolvedUrl);
      if (parsed.platform !== source.platform || seen.has(parsed.externalId)) continue;
      seen.add(parsed.externalId);
      items.push({
        sourceUrl: parsed.normalizedUrl,
        title: link.text.trim().slice(0, 240),
        creatorName: "未知作者",
        discoveryMethod: "browser" as const,
      });
    } catch {
      continue;
    }
    if (items.length >= source.maxResults) break;
  }
  return { items };
}
