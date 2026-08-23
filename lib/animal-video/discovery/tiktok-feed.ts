import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { chromium } from "playwright-core";

import { resolveBrowserExecutable } from "../../browser-publish/browser-session";
import { parseAnimalSourceUrl } from "../source-url";
import type { AnimalEvidenceFrame } from "../types";
import { discoveryProfilePath } from "./browser";

export interface TikTokFeedObservation {
  sourceUrl: string;
  title: string;
  creatorName: string;
  creatorHandle?: string;
  popularity?: number;
  evidenceFrames: AnimalEvidenceFrame[];
}

export interface TikTokFeedReader {
  next(index: number): Promise<
    | (Omit<TikTokFeedObservation, "evidenceFrames"> & { frames: AnimalEvidenceFrame[] })
    | { status: "skip" }
    | undefined
  >;
}

export function findTikTokVideoUrl(candidates: readonly string[]) {
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate, "https://www.tiktok.com");
      url.search = "";
      url.hash = "";
      const parsed = parseAnimalSourceUrl(url.href);
      if (parsed.platform === "tiktok") return parsed.normalizedUrl;
    } catch {
      // For You、作者主页和分享菜单中的非视频链接都不是可采集的视频来源。
    }
  }
  return undefined;
}

export function buildTikTokFeedVideoUrl(input: { playerId?: string | null; authorHref?: string | null }) {
  const videoId = input.playerId?.match(/(?:^|-)xgwrapper-\d+-(\d{10,})$/)?.[1];
  if (!videoId || !input.authorHref) return undefined;
  try {
    const author = new URL(input.authorHref, "https://www.tiktok.com");
    const handle = author.pathname.match(/^\/@([^/]+)$/)?.[1];
    return handle ? findTikTokVideoUrl([`https://www.tiktok.com/@${handle}/video/${videoId}`]) : undefined;
  } catch {
    return undefined;
  }
}

export function parseTikTokPopularity(value?: string | null) {
  const matched = value?.trim().toLowerCase().replaceAll(",", "").match(/(\d+(?:\.\d+)?)\s*(k|m|b|万|亿)?/);
  if (!matched) return 0;
  const multiplier = {
    k: 1_000,
    m: 1_000_000,
    b: 1_000_000_000,
    "万": 10_000,
    "亿": 100_000_000,
  }[matched[2] ?? ""] ?? 1;
  return Math.round(Number(matched[1]) * multiplier);
}

export async function advanceTikTokFeed(dependencies: {
  identity: () => Promise<string | undefined>;
  wheel: () => Promise<void>;
  wait: (milliseconds: number) => Promise<void>;
}) {
  const before = await dependencies.identity();
  await dependencies.wheel();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await dependencies.wait(250);
    const after = await dependencies.identity();
    if (after && after !== before) return true;
  }
  return false;
}

export async function collectTikTokFeedObservations(
  options: { maxVideos: number; minimumPopularity?: number },
  reader: TikTokFeedReader,
) {
  const seen = new Set<string>();
  const items: TikTokFeedObservation[] = [];
  let viewedCount = 0;
  for (let index = 0; index < options.maxVideos; index += 1) {
    const item = await reader.next(index);
    if (!item) break;
    viewedCount += 1;
    if ("status" in item) continue;
    if ((item.popularity ?? 0) < (options.minimumPopularity ?? 0)) continue;
    const parsed = parseAnimalSourceUrl(item.sourceUrl);
    if (parsed.platform !== "tiktok" || seen.has(parsed.externalId) || item.frames.length !== 3) continue;
    seen.add(parsed.externalId);
    items.push({ ...item, sourceUrl: parsed.normalizedUrl, evidenceFrames: item.frames });
  }
  return { viewedCount, items };
}

function evidencePaths(sourceUrl: string) {
  const key = createHash("sha256").update(sourceUrl).digest("hex");
  const root = path.join(process.cwd(), "public", "generated", "animal", "feed-evidence");
  mkdirSync(root, { recursive: true });
  return [0, 1, 2].map((index) => ({
    outputPath: path.join(root, `${key}-${index}.jpg`),
    relativePath: `/generated/animal/feed-evidence/${key}-${index}.jpg`,
  }));
}

async function visibleTikTokVideo(page: import("playwright-core").Page) {
  const videos = page.locator("video");
  const count = await videos.count();
  for (let index = 0; index < count; index += 1) {
    const video = videos.nth(index);
    const box = await video.boundingBox();
    if (box && box.width > 120 && box.height > 120 && box.y < 1000 && box.y + box.height > 0) return video;
  }
  return videos.first();
}

async function currentTikTokVideoCandidates(page: import("playwright-core").Page) {
  const values = await page.evaluate(() => {
    const visibleVideo = Array.from(document.querySelectorAll("video")).find((candidate) => {
      const rect = candidate.getBoundingClientRect();
      return rect.width > 120 && rect.height > 120 && rect.top < window.innerHeight && rect.bottom > 0;
    });
    const card = visibleVideo?.closest('section[data-e2e="feed-video"]');
    const playerId = card?.querySelector('[id^="xgwrapper-"]')?.id;
    const authorHref = (card?.querySelector('a[data-e2e="video-author-avatar"][href], a[href^="/@"]') as HTMLAnchorElement | null)?.href;
    const likeText = card?.querySelector('[data-e2e="like-count"]')?.textContent;
    const roots: Element[] = [document.documentElement];
    let current = visibleVideo?.parentElement;
    for (let level = 0; current && level < 8; level += 1, current = current.parentElement) roots.unshift(current);
    const result = new Set<string>([location.href]);
    for (const root of roots) {
      for (const anchor of Array.from(root.querySelectorAll("a[href]"))) {
        result.add((anchor as HTMLAnchorElement).href);
      }
      for (const element of Array.from(root.querySelectorAll("[data-share-url], [data-href], [data-url], [href]"))) {
        for (const attribute of ["data-share-url", "data-href", "data-url", "href"]) {
          const value = element.getAttribute(attribute);
          if (value) result.add(value);
        }
      }
    }
    for (const meta of Array.from(document.querySelectorAll('meta[property="og:url"], meta[name="twitter:url"]'))) {
      const value = meta.getAttribute("content");
      if (value) result.add(value);
    }
    return { candidates: [...result], playerId, authorHref, likeText };
  });
  return values;
}

export async function readAuthorizedTikTokFeed(options: { maxVideos: number; minimumPopularity?: number }) {
  const profileDir = discoveryProfilePath("tiktok");
  mkdirSync(profileDir, { recursive: true });
  const context = await chromium.launchPersistentContext(profileDir, {
    executablePath: resolveBrowserExecutable(),
    headless: process.env.DISCOVERY_HEADLESS === "1",
    viewport: null,
    args: ["--start-maximized", "--disable-notifications"],
  });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto("https://www.tiktok.com/foryou", { waitUntil: "domcontentloaded", timeout: 45_000 });
    const currentVideoIdentity = () => page.evaluate(() => {
      const videos = Array.from(document.querySelectorAll("video")) as HTMLVideoElement[];
      const visible = videos.find((candidate) => {
        const rect = candidate.getBoundingClientRect();
        return rect.width > 120 && rect.height > 120 && rect.top < window.innerHeight && rect.bottom > 0;
      });
      return visible?.currentSrc || visible?.src || visible?.poster || undefined;
    });
    const advance = () => advanceTikTokFeed({
      identity: currentVideoIdentity,
      wheel: async () => {
        const box = await page.locator("video").first().boundingBox();
        if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, Math.max(720, (await page.evaluate(() => window.innerHeight)) * 0.95));
      },
      wait: (milliseconds) => page.waitForTimeout(milliseconds),
    });
    return await collectTikTokFeedObservations(options, {
      next: async () => {
        const video = await visibleTikTokVideo(page);
        await video.waitFor({ state: "visible", timeout: 12_000 }).catch(() => undefined);
        await page.waitForFunction(() => {
          const visibleVideo = Array.from(document.querySelectorAll("video")).find((candidate) => {
            const rect = candidate.getBoundingClientRect();
            return rect.width > 120 && rect.height > 120 && rect.top < window.innerHeight && rect.bottom > 0;
          });
          const card = visibleVideo?.closest('section[data-e2e="feed-video"]');
          return Boolean(
            card?.querySelector('[id^="xgwrapper-"]')
            && card?.querySelector('a[data-e2e="video-author-avatar"][href], a[href^="/@"]'),
          );
        }, { timeout: 10_000 }).catch(() => undefined);
        const current = await currentTikTokVideoCandidates(page);
        const sourceUrl = findTikTokVideoUrl(current.candidates)
          ?? buildTikTokFeedVideoUrl(current);
        if (!sourceUrl) {
          await advance();
          return { status: "skip" as const };
        }
        const popularity = parseTikTokPopularity(current.likeText);
        if (popularity < (options.minimumPopularity ?? 0)) {
          await advance();
          return { status: "skip" as const };
        }
        const paths = evidencePaths(sourceUrl);
        const frames: AnimalEvidenceFrame[] = [];
        for (const [index, output] of paths.entries()) {
          if (!existsSync(output.outputPath)) {
            await page.waitForTimeout(index === 0 ? 800 : 900);
            await video.screenshot({ path: output.outputPath, type: "jpeg", quality: 80, timeout: 12_000 });
          }
          frames.push({ path: output.relativePath, seconds: 0.8 + index * 0.9 });
        }
        const title = (await page.locator("h1").first().textContent().catch(() => ""))?.trim() || "TikTok 推荐视频";
        const creatorHandle = new URL(sourceUrl).pathname.match(/^\/@([^/]+)\//)?.[1];
        await advance();
        return {
          sourceUrl,
          title,
          creatorName: creatorHandle ? `@${creatorHandle}` : "未知作者",
          creatorHandle: creatorHandle ? `@${creatorHandle}` : undefined,
          popularity,
          frames,
        };
      },
    });
  } finally {
    await context.close();
  }
}
