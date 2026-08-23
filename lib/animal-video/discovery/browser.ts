import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { chromium, type Page } from "playwright-core";

import { resolveBrowserExecutable } from "../../browser-publish/browser-session";
import { isAnimalShortSourceUrl, parseAnimalSourceUrl } from "../source-url";
import type { AnimalDiscoverySource } from "../types";
import {
  DiscoveryActionRequiredError,
  type DiscoveryPageSnapshot,
  type DiscoveryResult,
  type VisibleDiscoveryLink,
} from "./types";

export interface BrowserDiscoveryDependencies {
  loadPage?: (url: string) => Promise<DiscoveryPageSnapshot>;
  resolveUrl?: (url: string) => Promise<string>;
  capturePreview?: (url: string, platform: AnimalDiscoverySource["platform"]) => Promise<string | undefined>;
}

export function discoveryProfilePath(platform: AnimalDiscoverySource["platform"]) {
  return path.join(process.cwd(), "data", "discovery-browser-profiles", platform);
}

export function discoveryLoginUrl(platform: Exclude<AnimalDiscoverySource["platform"], "youtube">) {
  if (platform === "tiktok") return "https://www.tiktok.com/";
  if (platform === "douyin") return "https://www.douyin.com/";
  return "https://www.xiaohongshu.com/";
}

export function discoveryLoginLaunchOptions(platform: Exclude<AnimalDiscoverySource["platform"], "youtube">) {
  const profileDir = discoveryProfilePath(platform);
  return {
    profileDir,
    args: [
      `--user-data-dir=${profileDir}`,
      "--new-window",
      "--start-maximized",
      discoveryLoginUrl(platform),
    ],
    windowsHide: false,
  };
}

export function openDiscoveryLoginBrowser(platform: Exclude<AnimalDiscoverySource["platform"], "youtube">) {
  const options = discoveryLoginLaunchOptions(platform);
  const { profileDir } = options;
  mkdirSync(profileDir, { recursive: true });
  const child = spawn(resolveBrowserExecutable(), options.args, {
    detached: true,
    stdio: "ignore",
    windowsHide: options.windowsHide,
  });
  child.unref();
  return { profileDir };
}

export function browserDiscoveryUrl(source: AnimalDiscoverySource) {
  if (source.kind === "creator") return source.queryOrUrl;
  const query = encodeURIComponent(source.queryOrUrl);
  if (source.platform === "tiktok") return `https://www.tiktok.com/search?q=${query}`;
  if (source.platform === "douyin") return `https://www.douyin.com/search/${query}`;
  if (source.platform === "xiaohongshu") return `https://www.xiaohongshu.com/search_result?keyword=${query}`;
  throw new Error("浏览器发现不支持 YouTube");
}

function resultLinkSelector(platform: AnimalDiscoverySource["platform"]) {
  if (platform === "tiktok") return 'a[href*="/video/"]';
  if (platform === "douyin") return 'a[href*="/video/"]';
  if (platform === "xiaohongshu") return 'a[href*="/explore/"], a[href*="/discovery/item/"]';
  return "a[href]";
}

const GENERIC_DISCOVERY_TITLES = new Set([
  "综合", "用户", "视频", "直播", "照片", "获赞最多", "最新", "最相关",
]);

function isGenericDiscoveryTitle(value: string) {
  return GENERIC_DISCOVERY_TITLES.has(value.replace(/\s+/g, ""));
}

function discoveryTitle(link: DiscoveryPageSnapshot["links"][number]) {
  const direct = link.text.trim();
  const card = link.cardText?.trim() ?? "";
  if (!direct || isGenericDiscoveryTitle(direct)) return card || direct;
  return direct;
}

function creatorFromTikTokUrl(sourceUrl: string) {
  try {
    const match = new URL(sourceUrl).pathname.match(/^\/@([^/]+)\/video\//);
    if (!match?.[1]) return undefined;
    return `@${decodeURIComponent(match[1])}`;
  } catch {
    return undefined;
  }
}

function discoveredThumbnailUrl(link: DiscoveryPageSnapshot["links"][number]) {
  const candidates = [link.thumbnailUrl, ...(link.thumbnailCandidateUrls ?? [])];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:") return url.href;
    } catch {
      continue;
    }
  }
  return undefined;
}

async function waitForSearchResults(
  page: Page,
  platform: AnimalDiscoverySource["platform"],
) {
  const selector = resultLinkSelector(platform);
  await page.waitForFunction(
    (value: string) => document.querySelector(value) !== null,
    selector,
    { timeout: 10_000 },
  ).catch(() => undefined);
}

export async function collectDiscoveryLinksAcrossScrolls(options: {
  snapshot: () => Promise<VisibleDiscoveryLink[]>;
  scroll: () => Promise<boolean>;
  maxScreens?: number;
}): Promise<VisibleDiscoveryLink[]> {
  const links: VisibleDiscoveryLink[] = [];
  const maxScreens = options.maxScreens ?? 8;
  for (let screen = 0; screen < maxScreens; screen += 1) {
    links.push(...await options.snapshot());
    if (!await options.scroll()) break;
  }
  return links;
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
    await waitForSearchResults(page, platform);
    const snapshotLinks = () => page.evaluate(() => (
      Array.from(document.querySelectorAll("a[href]")).slice(0, 200).map((anchor) => {
        const element = anchor as HTMLAnchorElement;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        const card = element.closest("article, [role='article'], [data-e2e*='search'], [data-e2e*='item'], [class*='card'], [class*='item'], [class*='note']") ?? element.parentElement;
        const mediaRoot = card ?? element;
        const thumbnailCandidateUrls = new Set<string>();
        const addCandidate = (value: string | null | undefined) => {
          if (value?.trim()) thumbnailCandidateUrls.add(value.trim());
        };
        const backgroundUrls = (value: string) => {
          for (const match of value.matchAll(/url\\((?:["']?)(.*?)(?:["']?)\\)/g)) addCandidate(match[1]);
        };
        for (const image of Array.from(mediaRoot.querySelectorAll("img"))) {
          const item = image as HTMLImageElement;
          addCandidate(item.currentSrc);
          addCandidate(item.src);
          addCandidate(item.getAttribute("data-src"));
          addCandidate(item.getAttribute("data-lazy-src"));
          addCandidate(item.getAttribute("data-original"));
          addCandidate(item.getAttribute("data-url"));
        }
        for (const video of Array.from(mediaRoot.querySelectorAll("video"))) {
          addCandidate((video as HTMLVideoElement).poster);
        }
        const backgroundElements = [
          mediaRoot,
          ...Array.from(mediaRoot.querySelectorAll("[style*='background'], [class*='cover'], [class*='poster']")).slice(0, 20),
        ];
        for (const backgroundElement of backgroundElements) {
          backgroundUrls(getComputedStyle(backgroundElement).backgroundImage);
        }
        return {
          href: element.href,
          text: (element.innerText || element.getAttribute("aria-label") || element.getAttribute("title") || "").trim(),
          cardText: ((card as HTMLElement | null)?.innerText || card?.textContent || "").trim().slice(0, 500),
          thumbnailCandidateUrls: [...thumbnailCandidateUrls],
          visible: style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0,
        };
      })
    ));
    const links = await collectDiscoveryLinksAcrossScrolls({
      snapshot: snapshotLinks,
      scroll: async () => {
        const moved = await page.evaluate(() => {
          const before = window.scrollY;
          window.scrollBy(0, Math.max(480, window.innerHeight * 0.85));
          return window.scrollY > before;
        });
        if (moved) await page.waitForTimeout(700);
        return moved;
      },
      maxScreens: platform === "tiktok" ? 8 : 4,
    });
    return await page.evaluate((collectedLinks) => ({
      title: document.title,
      antiAutomationDetected: /captcha|验证|安全验证|滑块/.test(document.body.innerText.toLowerCase()),
      links: collectedLinks,
    }), links);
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

function discoveryPreviewPath(sourceUrl: string) {
  const fileName = `${createHash("sha256").update(sourceUrl).digest("hex")}.jpg`;
  const relativeUrl = `/generated/animal/discovery-previews/${fileName}`;
  return {
    outputDirectory: path.join(process.cwd(), "public", "generated", "animal", "discovery-previews"),
    outputPath: path.join(process.cwd(), "public", "generated", "animal", "discovery-previews", fileName),
    relativeUrl,
  };
}

async function captureBrowserVideoPreview(
  sourceUrl: string,
  platform: AnimalDiscoverySource["platform"],
): Promise<string | undefined> {
  const preview = discoveryPreviewPath(sourceUrl);
  if (existsSync(preview.outputPath)) return preview.relativeUrl;
  const profileDir = discoveryProfilePath(platform);
  mkdirSync(profileDir, { recursive: true });
  mkdirSync(preview.outputDirectory, { recursive: true });
  const context = await chromium.launchPersistentContext(profileDir, {
    executablePath: resolveBrowserExecutable(),
    headless: process.env.DISCOVERY_HEADLESS === "1",
    viewport: null,
    args: ["--start-maximized", "--disable-notifications"],
  });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(sourceUrl, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll("video")).some((video) => {
        const rect = video.getBoundingClientRect();
        return rect.width >= 120 && rect.height >= 120 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
      }),
      { timeout: 10_000 },
    ).catch(() => undefined);
    const videoIndex = await page.evaluate(async () => {
      const videos = Array.from(document.querySelectorAll("video"));
      const index = videos.findIndex((video) => {
        const rect = video.getBoundingClientRect();
        return rect.width >= 120 && rect.height >= 120;
      });
      const video = videos[index];
      if (!video) return -1;
      video.muted = true;
      await video.play().catch(() => undefined);
      if (Number.isFinite(video.duration) && video.duration > 1) {
        const targetTime = Math.min(Math.max(0.1, video.duration / 3), video.duration - 0.1);
        await new Promise<void>((resolve) => {
          const finish = () => resolve();
          video.addEventListener("seeked", finish, { once: true });
          video.addEventListener("error", finish, { once: true });
          window.setTimeout(finish, 3_000);
          video.currentTime = targetTime;
        });
      } else {
        await new Promise((resolve) => window.setTimeout(resolve, 800));
      }
      return index;
    });
    if (videoIndex < 0) return undefined;
    await page.locator("video").nth(videoIndex).screenshot({ path: preview.outputPath, type: "jpeg", quality: 80, timeout: 15_000 });
    return preview.relativeUrl;
  } catch {
    return undefined;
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
  const rawResultLimit = Math.min(200, source.maxResults * 3);
  for (const link of snapshot.links) {
    const title = discoveryTitle(link);
    if (!link.visible || !title) continue;
    try {
      const resolvedUrl = isAnimalShortSourceUrl(link.href)
        ? await (dependencies.resolveUrl ?? ((value: string) => resolveBrowserUrl(value, source.platform)))(link.href)
        : link.href;
      const parsed = parseAnimalSourceUrl(resolvedUrl);
      if (parsed.platform !== source.platform || seen.has(parsed.externalId)) continue;
      seen.add(parsed.externalId);
      const creatorHandle = source.platform === "tiktok" ? creatorFromTikTokUrl(parsed.normalizedUrl) : undefined;
      const item: DiscoveryResult["items"][number] = {
        sourceUrl: parsed.normalizedUrl,
        title: title.slice(0, 240),
        creatorName: creatorHandle ?? "未知作者",
        discoveryMethod: "browser" as const,
      };
      if (creatorHandle) item.creatorHandle = creatorHandle;
      const thumbnailUrl = discoveredThumbnailUrl(link);
      const fallbackPreview = thumbnailUrl || source.platform !== "tiktok"
        ? undefined
        : await (dependencies.capturePreview ?? captureBrowserVideoPreview)(parsed.normalizedUrl, source.platform);
      if (thumbnailUrl ?? fallbackPreview) item.thumbnailUrl = thumbnailUrl ?? fallbackPreview;
      items.push(item);
    } catch {
      continue;
    }
    if (items.length >= rawResultLimit) break;
  }
  if (items.length === 0) {
    throw new DiscoveryActionRequiredError(
      `未在${source.platform}页面读取到可识别的视频链接；请在发现浏览器完成登录或安全验证，并确认搜索结果已经显示后重试`,
    );
  }
  return { items };
}
