import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { chromium } from "playwright-core";

import { resolveBrowserExecutable } from "../../browser-executable";
import { parseAnimalSourceUrl } from "../source-url";
import type { AnimalEvidenceFrame } from "../types";
import { discoveryProfilePath } from "./session";
import { DiscoveryActionRequiredError } from "./types";
import { tikTokLikeState } from "./tiktok-like";

export interface TikTokFeedObservation {
  browseLogId?: string;
  liked?: boolean;
  sourceUrl: string;
  title: string;
  creatorName: string;
  creatorHandle?: string;
  popularity?: number;
  evidenceFrames: AnimalEvidenceFrame[];
}

export interface TikTokFeedVisit {
  sourceUrl?: string;
  title: string;
  creatorName: string;
  popularity?: number;
  evidenceFrames: AnimalEvidenceFrame[];
  liked?: boolean;
  status: "observed" | "skipped" | "failed";
  reason?: string;
}

export interface TikTokFeedReader {
  next(index: number): Promise<
    | (Omit<TikTokFeedObservation, "evidenceFrames"> & { frames: AnimalEvidenceFrame[] })
    | { status: "skip"; reason?: string }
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
  const skipped: Record<string, number> = {};
  let viewedCount = 0;
  for (let index = 0; index < options.maxVideos; index += 1) {
    const item = await reader.next(index);
    if (!item) break;
    viewedCount += 1;
    if ("status" in item) {
      const reason = item.reason ?? "未识别到视频";
      skipped[reason] = (skipped[reason] ?? 0) + 1;
      continue;
    }
    if (item.popularity === undefined && (options.minimumPopularity ?? 0) > 0) throw new Error("未读取到点赞数，不能按最低热度筛选");
    if ((item.popularity ?? 0) < (options.minimumPopularity ?? 0)) {
      skipped["低于最低点赞数"] = (skipped["低于最低点赞数"] ?? 0) + 1;
      continue;
    }
    const parsed = parseAnimalSourceUrl(item.sourceUrl);
    if (parsed.platform !== "tiktok" || seen.has(parsed.externalId) || item.frames.length !== 3) continue;
    seen.add(parsed.externalId);
    items.push({ ...item, sourceUrl: parsed.normalizedUrl, evidenceFrames: item.frames });
  }
  return { viewedCount, items, skipped };
}

function evidencePaths(sourceUrl: string) {
  const key = createHash("sha256").update(sourceUrl).digest("hex") + "-" + randomUUID();
  const root = path.join(process.cwd(), "public", "generated", "animal", "feed-evidence");
  mkdirSync(root, { recursive: true });
  return [0, 1, 2].map((index) => ({
    outputPath: path.join(root, `${key}-${index}.jpg`),
    relativePath: `/generated/animal/feed-evidence/${key}-${index}.jpg`,
  }));
}

export async function currentTikTokVideoCandidates(page: import("playwright-core").Page) {
  const values = await page.evaluate(() => {
    const videos = Array.from(document.querySelectorAll("video"));
    const visibleVideo = videos.map((candidate) => {
      const rect = candidate.getBoundingClientRect();
      const area = Math.max(0, Math.min(rect.right, innerWidth) - Math.max(rect.left, 0))
        * Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
      return { candidate, area: rect.width > 120 && rect.height > 120 ? area : 0 };
    }).filter((item) => item.area > 0).sort((a, b) => b.area - a.area)[0]?.candidate;
    const card = visibleVideo?.closest('[data-e2e="feed-video"]');
    const playerId = card?.querySelector('[id^="xgwrapper-"]')?.id;
    const authorHref = (card?.querySelector('a[data-e2e="video-author-avatar"][href], a[href^="/@"]') as HTMLAnchorElement | null)?.href;
    // Some layouts put the action rail beside the video section. Only expand
    // into ancestors containing this one video, never into the whole feed.
    let actionRoot = card;
    for (let parent = card?.parentElement, depth = 0; parent && depth < 5; parent = parent.parentElement, depth++) {
      if (parent === document.body || parent === document.documentElement || parent.querySelectorAll("video").length !== 1) break;
      actionRoot = parent;
    }
    const countNodes = Array.from(actionRoot?.querySelectorAll('[data-e2e="like-count"]') ?? []);
    const visibleCount = countNodes.filter((node) => node.getClientRects().length > 0);
    const counts = (visibleCount.length ? visibleCount : countNodes).map((node) => node.textContent?.trim()).filter((value) => value && /\d/.test(value));
    const likeButtons = Array.from(actionRoot?.querySelectorAll('button, [role="button"]') ?? []).filter((node) => {
      const label = node.getAttribute("aria-label") ?? "";
      return /^(like|unlike|点赞|取消点赞)(\b|\s|[，,:：]|$)/i.test(label) || node.matches('[data-e2e="like-icon"]') || Boolean(node.querySelector('[data-e2e="like-icon"]'));
    });
    const buttonCounts = likeButtons.flatMap((node) => {
      const text = node.textContent?.trim() ?? "";
      if (/^\d[\d,.]*\s*[kmb万亿]?$/i.test(text)) return [text];
      const label = node.getAttribute("aria-label") ?? "";
      const match = label.match(/(?:\blikes?\b|点赞)[^\d]*([\d,.]+\s*[kmb万亿]?)/i)
        ?? label.match(/([\d,.]+\s*[kmb万亿]?)\s*(?:likes?\b|个?赞)/i);
      return match ? [match[1]] : [];
    });
    const uniqueCounts = [...new Set(counts.length ? counts : buttonCounts)];
    const likeText = uniqueCounts.length === 1 ? uniqueCounts[0] : undefined;
    const roots: Element[] = card ? [card] : [];
    const result = new Set<string>();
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
    return { candidates: [...result], playerId, authorHref, likeText,
      likePressed: likeButtons.length === 1 ? likeButtons[0].getAttribute("aria-pressed") : null,
      likeLabel: likeButtons.length === 1 ? likeButtons[0].getAttribute("aria-label") : null,
      videoIndex: visibleVideo ? videos.indexOf(visibleVideo) : -1,
      ready: Boolean(visibleVideo && visibleVideo.readyState >= 2 && visibleVideo.videoWidth > 0),
      title: card?.querySelector('[data-e2e="video-desc"], h1')?.textContent?.trim(),
      likeDiagnostics: {
        countNodeCount: countNodes.length,
        countTexts: counts,
        buttons: likeButtons.map((node) => ({ label: node.getAttribute("aria-label"), text: node.textContent?.trim().slice(0, 100) })),
        nearbyMarkers: Array.from(actionRoot?.querySelectorAll("[data-e2e]") ?? []).map((node) => node.getAttribute("data-e2e")).slice(0, 60),
      },
    };
  });
  return values;
}

export async function readAuthorizedTikTokFeed(options: {
  maxVideos?: number;
  minimumPopularity?: number;
  signal?: AbortSignal;
  onObservation?: (item: TikTokFeedObservation, page: import("playwright-core").Page) => Promise<void>;
  onVisit?: (item: TikTokFeedVisit) => Promise<string>;
}) {
  const profileDir = discoveryProfilePath();
  mkdirSync(profileDir, { recursive: true });
  const context = await chromium.launchPersistentContext(profileDir, {
    executablePath: resolveBrowserExecutable(),
    headless: process.env.DISCOVERY_HEADLESS === "1",
    viewport: null,
    args: ["--start-maximized", "--disable-notifications"],
  });
  let lastSnapshot: Awaited<ReturnType<typeof currentTikTokVideoCandidates>> | undefined;
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto("https://www.tiktok.com/foryou", { waitUntil: "domcontentloaded", timeout: 45_000 });
    const currentVideoIdentity = async () => {
      const current = await currentTikTokVideoCandidates(page);
      return buildTikTokFeedVideoUrl(current) ?? findTikTokVideoUrl(current.candidates);
    };
    const advance = () => advanceTikTokFeed({
      identity: currentVideoIdentity,
      wheel: async () => {
        const current = await currentTikTokVideoCandidates(page);
        const box = current.videoIndex >= 0 ? await page.locator("video").nth(current.videoIndex).boundingBox() : null;
        if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, Math.max(720, (await page.evaluate(() => window.innerHeight)) * 0.95));
      },
      wait: (milliseconds) => page.waitForTimeout(milliseconds),
    });
    return await collectTikTokFeedObservations({ ...options, maxVideos: options.maxVideos ?? Number.MAX_SAFE_INTEGER }, {
      next: async (index) => {
        if (options.signal?.aborted) return undefined;
        if (index > 0 && !await advance()) {
          if (options.signal?.aborted || page.isClosed()) return undefined;
          throw new DiscoveryActionRequiredError("推荐流没有切换到下一条，已停止刷动；请检查页面或安全验证");
        }
        await page.waitForTimeout(1_500);
        let current = await currentTikTokVideoCandidates(page);
        const deadline = Date.now() + 15_000;
        while ((!current.ready || !(buildTikTokFeedVideoUrl(current) ?? findTikTokVideoUrl(current.candidates))
          || ((options.minimumPopularity ?? 0) > 0 && !/\d/.test(current.likeText ?? ""))) && Date.now() < deadline) {
          await page.waitForTimeout(500);
          current = await currentTikTokVideoCandidates(page);
        }
        lastSnapshot = current;
        const sourceUrl = buildTikTokFeedVideoUrl(current)
          ?? findTikTokVideoUrl(current.candidates);
        const creatorHandle = sourceUrl ? new URL(sourceUrl).pathname.match(/^\/@([^/]+)\//)?.[1] : undefined;
        const title = current.title || "TikTok 推荐视频";
        const creatorName = creatorHandle ? `@${creatorHandle}` : "未知作者";
        const liked = tikTokLikeState(current.likePressed, current.likeLabel);
        const popularity = /\d/.test(current.likeText ?? "") ? parseTikTokPopularity(current.likeText) : undefined;
        const visit = (status: TikTokFeedVisit["status"], reason?: string, evidenceFrames: AnimalEvidenceFrame[] = []) => options.onVisit?.({
          sourceUrl, title, creatorName, liked, popularity, evidenceFrames, status, reason,
        });
        if (!current.ready) {
          await visit("failed", "视频未加载，无法截图或识别");
          throw new DiscoveryActionRequiredError("视频未加载完成，已停止刷动；请检查网络、登录或安全验证");
        }
        const video = page.locator("video").nth(current.videoIndex);
        if (!sourceUrl) {
          await visit("failed", "无法读取视频链接");
          throw new DiscoveryActionRequiredError("无法读取当前视频链接，已停止刷动；请检查推荐流页面结构或安全验证");
        }
        if ((options.minimumPopularity ?? 0) > 0 && !/\d/.test(current.likeText ?? "")) {
          await visit("failed", "未读取到点赞数，未送模型识别");
          throw new DiscoveryActionRequiredError("未读取到当前视频点赞数，已停止刷动；不会把未加载的数据当成 0");
        }
        const belowMinimum = (popularity ?? 0) < (options.minimumPopularity ?? 0);
        const paths = evidencePaths(sourceUrl);
        const frames: AnimalEvidenceFrame[] = [];
        try {
          for (const [index, output] of (belowMinimum ? paths.slice(0, 1) : paths).entries()) {
            await page.waitForTimeout(index === 0 ? 800 : 900);
            await video.screenshot({ path: output.outputPath, type: "jpeg", quality: 80, timeout: 12_000 });
            frames.push({ path: output.relativePath, seconds: 0.8 + index * 0.9 });
          }
        } catch (error) {
          await visit("failed", "截图失败，未送模型识别", frames);
          throw error;
        }
        if (belowMinimum) {
          await visit("skipped", `点赞数 ${popularity ?? 0} 低于最低要求 ${options.minimumPopularity}`, frames);
          return { status: "skip" as const, reason: "低于最低点赞数" };
        }
        const browseLogId = await visit("observed", undefined, frames);
        await options.onObservation?.({ sourceUrl, title, creatorName, browseLogId, liked,
          creatorHandle: creatorHandle ? `@${creatorHandle}` : undefined, popularity, evidenceFrames: frames }, page);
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
  } catch (error) {
    if (options.signal?.aborted || /Target page, context or browser has been closed/i.test(error instanceof Error ? error.message : String(error))) {
      return { viewedCount: 0, items: [], skipped: {} };
    }
    const root = path.join(process.cwd(), "data", "feed-diagnostics");
    try {
      mkdirSync(root, { recursive: true });
      const file = path.join(root, `${Date.now()}.json`);
      writeFileSync(file, JSON.stringify({ error: error instanceof Error ? error.message : String(error), snapshot: lastSnapshot }, null, 2), "utf8");
      if (error instanceof Error) error.message += `；诊断记录：${file}`;
    } catch { /* Preserve the original failure if diagnostics cannot be written. */ }
    throw error;
  } finally {
    await context.close();
  }
}
