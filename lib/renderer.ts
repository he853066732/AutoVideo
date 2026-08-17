import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import { chromium, type Browser, type Page } from "playwright-core";

import { getCandidate, updateCandidate } from "./database";
import {
  loadSensitiveMaskingConfig,
  renderMaskedText,
  type SensitiveMaskingConfig,
} from "./sensitive-masking";
import type { Candidate } from "./types";
import {
  calculateReadingPageDuration,
  distributePageDuration,
  limitVideoPageDurations,
  MAX_VIDEO_COMMENTS,
  paginateComments,
} from "./video-timeline";

const CHROME_PATHS = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

const DEFAULT_MUSIC_VOLUME = 0.16;
const DEFAULT_SOURCE_PAGE_SECONDS = 5;
const DEFAULT_COMMENT_PAGE_SECONDS = 4;
const DEFAULT_READING_CHARACTERS_PER_SECOND = 10;
const DEFAULT_SOURCE_PAGE_MAX_SECONDS = 30;
const DEFAULT_COMMENT_PAGE_MAX_SECONDS = 20;
const DEFAULT_VIDEO_MAX_SECONDS = 300;
const DEFAULT_PTT_COMMENTS_PER_PAGE = 6;
const DEFAULT_X_COMMENTS_PER_PAGE = 3;
const DEFAULT_PTT_MUSIC_PATH = path.join("assets", "music", "ptt-default.mp3");
export const PTT_CAPTURE_REMOVAL_SELECTOR = [
  ".push",
  ".f2",
  ".article-metaline",
  ".article-metaline-right",
  "#topbar-container",
  "#navigation-container",
  "#navigation",
  ".bbs-footer",
].join(", ");
export interface VideoLayout {
  name: "landscape" | "portrait";
  width: number;
  height: number;
}

export const VIDEO_LAYOUTS: Record<VideoLayout["name"], VideoLayout> = {
  landscape: { name: "landscape", width: 1920, height: 1080 },
  portrait: { name: "portrait", width: 1080, height: 1920 },
};

const PTT_SOURCE_BODY_BASE_SIZE: Record<VideoLayout["name"], number> = {
  landscape: 36,
  portrait: 42,
};
const PTT_SOURCE_BODY_MAX_SIZE: Record<VideoLayout["name"], number> = {
  landscape: 50,
  portrait: 52,
};

export function isContentWithinFrame(frame: { scrollHeight: number; clientHeight: number }) {
  return frame.scrollHeight <= frame.clientHeight;
}

export interface SourceFrameFit {
  scrollHeight: number;
  clientHeight: number;
  contentBottom: number;
  bodyFontSize: number;
}

export async function fitPttSourceFrame(
  page: Page,
  maximumBodyFontSize: number,
  minimumBodyFontSize = 10,
): Promise<SourceFrameFit | undefined> {
  return page.evaluate(({ maximumSize, minimumSize }) => {
    const main = document.querySelector<HTMLElement>("#main-content");
    const body = main?.querySelector<HTMLElement>(".codex-post-body");
    const heading = main?.querySelector<HTMLElement>(".codex-post-title");
    const identity = main?.querySelector<HTMLElement>(".codex-post-identity");
    if (!main || !body) return undefined;

    let fittedSize = Number.parseFloat(getComputedStyle(body).fontSize);
    while (main.scrollHeight > main.clientHeight && fittedSize > minimumSize) {
      fittedSize -= 1;
      body.style.fontSize = `${fittedSize}px`;
      if (heading) heading.style.fontSize = `${Math.max(24, Math.min(48, fittedSize + 3))}px`;
      if (identity) identity.style.fontSize = `${Math.max(20, Math.min(38, fittedSize - 2))}px`;
    }
    if (main.scrollHeight <= main.clientHeight) {
      while (fittedSize < maximumSize) {
        const nextSize = fittedSize + 1;
        body.style.fontSize = `${nextSize}px`;
        if (heading) heading.style.fontSize = `${Math.max(24, Math.min(48, nextSize + 3))}px`;
        if (identity) identity.style.fontSize = `${Math.max(20, Math.min(38, nextSize - 2))}px`;
        if (main.scrollHeight > main.clientHeight) {
          body.style.fontSize = `${fittedSize}px`;
          if (heading) heading.style.fontSize = `${Math.max(24, Math.min(48, fittedSize + 3))}px`;
          if (identity) identity.style.fontSize = `${Math.max(20, Math.min(38, fittedSize - 2))}px`;
          break;
        }
        fittedSize = nextSize;
      }
    }
    const mainBox = main.getBoundingClientRect();
    const bodyBox = body.getBoundingClientRect();
    return {
      scrollHeight: main.scrollHeight,
      clientHeight: main.clientHeight,
      contentBottom: bodyBox.bottom - mainBox.top,
      bodyFontSize: fittedSize,
    };
  }, { maximumSize: maximumBodyFontSize, minimumSize: minimumBodyFontSize });
}
const SENSITIVE_MASK_CSS = `
  .sensitive-mask {
    --mask-units: 2;
    position: relative;
    display: inline-flex;
    width: calc(var(--mask-units) * 1em);
    height: 1.16em;
    margin: 0 0.05em;
    overflow: hidden;
    vertical-align: -0.2em;
    border-radius: 3px;
    isolation: isolate;
  }
  .sensitive-mask::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 0;
    background: repeating-conic-gradient(#202020 0 25%, #858585 0 50%, #3d3d3d 0 75%, #a5a5a5 0) 0 / 9px 9px;
  }
  .sensitive-mask__pixels {
    width: 100%;
    height: 100%;
  }
  .sensitive-mask__replacement {
    position: relative;
    z-index: 1;
    display: flex;
    width: 100%;
    height: 100%;
    align-items: center;
    justify-content: center;
    color: #ffffff;
    background: rgb(0 0 0 / 24%);
    font-family: "Microsoft YaHei", sans-serif;
    font-size: 0.78em;
    font-weight: 700;
    line-height: 1;
    letter-spacing: 0.04em;
  }
  .sensitive-mask__image {
    position: relative;
    z-index: 1;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 36%;
  }
`;

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function compactText(value: string, maxLength: number) {
  const normalized = value.replace(/\n{3,}/g, "\n\n").trim();
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength).trim()}……` : normalized;
}

function run(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let errorOutput = "";
    child.stderr.on("data", (chunk) => {
      errorOutput += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(errorOutput.slice(-1200) || `${command} 退出码 ${code}`));
    });
  });
}

async function launchBrowser(): Promise<Browser> {
  const executablePath = CHROME_PATHS.find(existsSync);
  if (!executablePath) throw new Error("没有找到 Chrome 或 Edge");
  return chromium.launch({ executablePath, headless: true });
}

async function captureSource(
  page: Page,
  candidate: Candidate,
  outputPath: string,
  screening: SensitiveMaskingConfig,
  layout: VideoLayout,
) {
  if (candidate.isDemo || !/^https:\/\//.test(candidate.sourceUrl)) return false;
  try {
    if (candidate.platform === "ptt") {
      await page.context().addCookies([
        { name: "over18", value: "1", domain: ".ptt.cc", path: "/" },
      ]);
    }
    await page.goto(candidate.sourceUrl, { waitUntil: "domcontentloaded", timeout: 25_000 });
    if (candidate.platform === "x") {
      const post = page.locator('article[data-testid="tweet"]').first();
      await post.waitFor({ state: "visible", timeout: 12_000 });
      await post.screenshot({ path: outputPath });
      return true;
    }

    const bodyText = candidate.originalText.replace(/\n--\s*$/, "").trim();
    const bodyHtml = renderMaskedText(
      bodyText,
      screening.blockedWords,
      screening.taiwanImageDataUrl,
    );
    const titleHtml = renderMaskedText(
      candidate.title,
      screening.blockedWords,
      screening.taiwanImageDataUrl,
    );
    const charactersPerRow = layout.name === "portrait" ? 24 : 52;
    const estimatedBodyRows = bodyText.split("\n").reduce(
      (rows, line) => rows + Math.max(1, Math.ceil([...line].length / charactersPerRow)),
      0,
    );
    const availableBodyHeight = layout.height - (layout.name === "portrait" ? 250 : 190);
    const fittedFontSize = Math.floor(availableBodyHeight / Math.max(1, estimatedBodyRows * 1.42));
    const bodyFontSize = Math.max(12, Math.min(layout.name === "portrait" ? 52 : 50, fittedFontSize));

    const sourcePrepared = await page.evaluate(
      ({
        authorName,
        bodyFontSize,
        bodyHtml,
        frameHeight,
        frameWidth,
        maskCss,
        removalSelector,
        titleHtml,
      }) => {
        document.querySelectorAll(removalSelector).forEach((node) => node.remove());

        document.documentElement.style.margin = "0";
        document.documentElement.style.background = "#0b0b0b";
        document.body.style.margin = "0";
        document.body.style.background = "#0b0b0b";

        const main = document.querySelector<HTMLElement>("#main-content");
        if (main) {
          const identity = document.createElement("div");
          identity.className = "codex-post-identity";
          identity.textContent = authorName;

          const heading = document.createElement("div");
          heading.className = "codex-post-title";
          heading.innerHTML = titleHtml;

          const body = document.createElement("div");
          body.className = "codex-post-body";
          body.innerHTML = bodyHtml;

          main.replaceChildren(identity, heading, body);
          main.style.boxSizing = "border-box";
          main.style.width = `${frameWidth}px`;
          main.style.height = `${frameHeight}px`;
          main.style.maxWidth = "none";
          main.style.margin = "0";
          main.style.padding = "30px 42px 36px";
          main.style.overflow = "hidden";
          main.style.background = "#0b0b0b";
          main.style.color = "#eeeeee";
          main.style.fontSize = `${bodyFontSize}px`;
          main.style.lineHeight = "1.42";
          main.style.whiteSpace = "pre-wrap";
          main.style.overflowWrap = "anywhere";

          const style = document.createElement("style");
          style.textContent = `${maskCss}
            #main-content .codex-post-identity {
              margin: 0 0 10px;
              color: #f0f0f0;
              font-size: ${Math.max(30, bodyFontSize - 5)}px;
              line-height: 1.2;
              text-decoration: underline;
              text-underline-offset: 5px;
            }
            #main-content .codex-post-title {
              margin: 0 0 18px;
              color: #e7b62f;
              font-size: ${Math.min(48, bodyFontSize + 3)}px;
              font-weight: 500;
              line-height: 1.35;
            }
            #main-content .codex-post-body {
              color: #eeeeee;
              font-size: ${bodyFontSize}px;
              line-height: 1.42;
              white-space: pre-wrap;
              overflow-wrap: anywhere;
            }
          `;
          document.head.appendChild(style);

          return true;
        }
        return false;
      },
      {
        authorName: candidate.authorName,
        bodyFontSize,
        bodyHtml,
        frameHeight: layout.height,
        frameWidth: layout.width,
        maskCss: SENSITIVE_MASK_CSS,
        removalSelector: PTT_CAPTURE_REMOVAL_SELECTOR,
        titleHtml,
      },
    );
    if (!sourcePrepared) return false;
    const capturedFrame = await fitPttSourceFrame(
      page,
      layout.name === "portrait" ? 52 : 50,
    );
    if (!capturedFrame || !isContentWithinFrame(capturedFrame)) return false;
    const article = page.locator("#main-content");
    await article.waitFor({ state: "visible", timeout: 8_000 });
    if (!await article.boundingBox()) return false;
    await page.screenshot({ path: outputPath });
    return true;
  } catch {
    return false;
  }
}

function sourceFallback(candidate: Candidate, screening: SensitiveMaskingConfig) {
  const identity = candidate.platform === "x"
    ? `${escapeHtml(candidate.authorName)} ${escapeHtml(candidate.authorHandle ?? "")}`
    : escapeHtml(candidate.authorName);
  const title = candidate.platform === "ptt"
    ? renderMaskedText(candidate.title, screening.blockedWords, screening.taiwanImageDataUrl)
    : escapeHtml(candidate.title);
  const body = candidate.originalText.replace(/\n--\s*$/, "").trim();
  const bodyHtml = candidate.platform === "ptt"
    ? renderMaskedText(body, screening.blockedWords, screening.taiwanImageDataUrl)
    : escapeHtml(body);
  return `
    <div class="source-card ${candidate.platform}">
      <div class="identity">${identity}</div>
      <h1>${title}</h1>
      <p>${bodyHtml}</p>
    </div>`;
}

export function buildPttSourcePageHtml(
  candidate: Candidate,
  bodyText: string,
  screening: SensitiveMaskingConfig,
  layout: VideoLayout = VIDEO_LAYOUTS.landscape,
  showHeader = true,
  bodyFontSize = PTT_SOURCE_BODY_BASE_SIZE[layout.name],
) {
  const identity = showHeader
    ? `<div class="codex-post-identity">${escapeHtml(candidate.authorName)}</div>`
    : "";
  const title = showHeader
    ? `<div class="codex-post-title">${renderMaskedText(
      candidate.title,
      screening.blockedWords,
      screening.taiwanImageDataUrl,
    )}</div>`
    : "";
  const body = renderMaskedText(
    bodyText,
    screening.blockedWords,
    screening.taiwanImageDataUrl,
  );
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><style>
    *{box-sizing:border-box}html,body{margin:0;width:${layout.width}px;height:${layout.height}px;overflow:hidden;background:#0b0b0b}
    body{font-family:Consolas,"Microsoft JhengHei","Microsoft YaHei",monospace;color:#eeeeee}
    #main-content{width:${layout.width}px;height:${layout.height}px;margin:0;padding:30px 42px 36px;overflow:hidden;background:#0b0b0b;color:#eeeeee}
    .codex-post-identity{margin:0 0 10px;color:#f0f0f0;font-size:${Math.max(30, bodyFontSize - 5)}px;line-height:1.2;text-decoration:underline;text-underline-offset:5px}
    .codex-post-title{margin:0 0 18px;color:#e7b62f;font-size:${Math.min(48, bodyFontSize + 3)}px;font-weight:500;line-height:1.35}
    .codex-post-body{margin:0;color:#eeeeee;font-size:${bodyFontSize}px;line-height:1.42;white-space:pre-wrap;overflow-wrap:anywhere}
    ${SENSITIVE_MASK_CSS}
  </style></head><body><main id="main-content" class="source-card" data-layout="${layout.name}">${identity}${title}<div class="codex-post-body">${body}</div></main></body></html>`;
}

async function pttSourcePageFits(
  page: Page,
  candidate: Candidate,
  bodyText: string,
  screening: SensitiveMaskingConfig,
  layout: VideoLayout,
  showHeader: boolean,
) {
  const baseline = PTT_SOURCE_BODY_BASE_SIZE[layout.name];
  await page.setContent(
    buildPttSourcePageHtml(candidate, bodyText, screening, layout, showHeader, baseline),
    { waitUntil: "load" },
  );
  const frame = await fitPttSourceFrame(page, baseline, baseline);
  return Boolean(frame && isContentWithinFrame(frame));
}

async function largestFittingSourcePrefix(
  page: Page,
  candidate: Candidate,
  value: string,
  screening: SensitiveMaskingConfig,
  layout: VideoLayout,
  showHeader: boolean,
) {
  const characters = [...value];
  let low = 1;
  let high = characters.length;
  let best = 0;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const prefix = characters.slice(0, middle).join("");
    if (await pttSourcePageFits(page, candidate, prefix, screening, layout, showHeader)) {
      best = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return best;
}

function sourceLineUnits(value: string) {
  return value.match(/[^\n]*\n|[^\n]+$/gu) ?? (value ? [value] : []);
}

export async function paginatePttSourceForLayout(
  page: Page,
  candidate: Candidate,
  screening: SensitiveMaskingConfig,
  layout: VideoLayout,
) {
  const sourceText = candidate.originalText.replace(/\n--\s*$/u, "").trim();
  if (!sourceText) return [""];
  const pages: string[] = [];
  let currentPage = "";

  for (const originalUnit of sourceLineUnits(sourceText)) {
    let remaining = originalUnit;
    while (remaining) {
      const showHeader = pages.length === 0;
      const proposed = `${currentPage}${remaining}`;
      if (await pttSourcePageFits(page, candidate, proposed, screening, layout, showHeader)) {
        currentPage = proposed;
        remaining = "";
        continue;
      }
      if (currentPage) {
        pages.push(currentPage);
        currentPage = "";
        continue;
      }

      const fittingCharacters = await largestFittingSourcePrefix(
        page,
        candidate,
        remaining,
        screening,
        layout,
        showHeader,
      );
      if (fittingCharacters <= 0) {
        throw new Error(`${layout.name} 原帖存在无法放入可读画布的内容`);
      }
      const characters = [...remaining];
      const prefix = characters.slice(0, fittingCharacters).join("");
      pages.push(prefix);
      remaining = characters.slice(fittingCharacters).join("");
    }
  }
  if (currentPage) pages.push(currentPage);
  return pages;
}

export function buildPosterHtml(
  candidate: Candidate,
  screening: SensitiveMaskingConfig,
  capturedImage?: string,
  layout: VideoLayout = VIDEO_LAYOUTS.landscape,
) {
  const sourceImage = capturedImage
    ? `<div class="capture-wrap"><img src="${capturedImage}" alt="原帖截图" /></div>`
    : sourceFallback(candidate, screening);
  const translated = candidate.sourceLanguage.toLowerCase().startsWith("zh")
    ? ""
    : `<section class="translation">${renderMaskedText(
      compactText(candidate.translatedText, 520),
      screening.blockedWords,
      screening.taiwanImageDataUrl,
    )}</section>`;
  const portrait = layout.name === "portrait";
  const pagePadding = portrait ? "58px 46px" : "34px 54px";
  const identitySize = portrait ? 38 : 34;
  const headingSize = portrait ? 52 : 50;
  const bodySize = portrait ? 42 : 39;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><style>
    *{box-sizing:border-box}html,body{margin:0;width:${layout.width}px;height:${layout.height}px;overflow:hidden;background:#0b0b0b}
    body{font-family:Consolas,"Microsoft JhengHei","Microsoft YaHei",monospace;color:#e8e8e8}
    .poster{width:${layout.width}px;height:${layout.height}px;background:#0b0b0b;overflow:hidden;display:flex;flex-direction:column}
    .capture-wrap{width:100%;height:100%;display:flex;align-items:flex-start;justify-content:flex-start;overflow:hidden}.capture-wrap img{width:100%;height:100%;object-fit:contain;object-position:left top}
    .source-card{height:100%;padding:${pagePadding};overflow:hidden}.identity{font-size:${identitySize}px;color:#c7c7c7;margin-bottom:20px}.source-card h1{font-size:${headingSize}px;line-height:1.22;margin:0 0 32px;color:#f1c52d}.source-card p{font-size:${bodySize}px;line-height:1.48;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
    .translation{position:absolute;left:54px;right:54px;bottom:34px;border-top:2px solid #2a2a2a;padding-top:22px;font-family:"Microsoft YaHei",sans-serif;font-size:34px;line-height:1.42;color:#efc72f;background:#0b0b0b}
    ${SENSITIVE_MASK_CSS}
  </style></head><body><main class="poster" data-layout="${layout.name}">${sourceImage}${translated}</main></body></html>`;
}

export function buildCommentPageHtml(
  candidate: Candidate,
  comments: Candidate["replies"],
  screening: SensitiveMaskingConfig = { blockedWords: [] },
  layout: VideoLayout = VIDEO_LAYOUTS.landscape,
) {
  const isPtt = candidate.platform === "ptt";
  const cards = comments.map((reply) => {
    const original = isPtt ? reply.originalText.trim() : compactText(reply.originalText, 360);
    const translated = compactText(reply.translatedText ?? reply.originalText, isPtt ? 230 : 360);
    if (isPtt) {
      return `<article class="ptt-comment"><div class="comment-author">${escapeHtml(reply.author)}</div><p>${renderMaskedText(
        original,
        screening.blockedWords,
        screening.taiwanImageDataUrl,
      )}</p></article>`;
    }
    return `<article class="x-comment">
      <div class="x-meta">${escapeHtml(reply.author)}</div>
      <p class="original">${escapeHtml(original)}</p>
      ${translated !== original ? `<p class="translated">${renderMaskedText(
        translated,
        screening.blockedWords,
        screening.taiwanImageDataUrl,
      )}</p>` : ""}
    </article>`;
  }).join("");
  const portrait = layout.name === "portrait";
  const authorSize = portrait ? 38 : 34;
  const commentSize = portrait ? 46 : 43;
  const padding = portrait ? "28px 38px" : "20px 28px";
  const commentsFlow = portrait ? "justify-content:flex-start" : "";
  const cardFlow = portrait
    ? "flex:0 0 auto;justify-content:flex-start"
    : "flex:1;justify-content:center";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /><style>
    *{box-sizing:border-box}html,body{margin:0;width:${layout.width}px;height:${layout.height}px;overflow:hidden;background:#0b0b0b}
    body{font-family:Consolas,"Microsoft JhengHei","Microsoft YaHei",monospace;color:#e9e9e9}
    .page{width:${layout.width}px;height:${layout.height}px;background:#0b0b0b;overflow:hidden}.comments{height:100%;display:flex;flex-direction:column;${commentsFlow};overflow:hidden}
    .ptt-comment,.x-comment{${cardFlow};min-height:0;border-bottom:2px solid #292929;padding:${padding};display:flex;flex-direction:column}.ptt-comment:last-child,.x-comment:last-child{border-bottom:0}
    .comment-author,.x-meta{font-size:${authorSize}px;line-height:1.15;color:#d8d8d8;text-decoration:underline;margin-bottom:10px}.ptt-comment p,.x-comment p{margin:0;color:#efc72f;font-size:${commentSize}px;line-height:1.32;overflow-wrap:anywhere}
    .x-comment .translated{font-family:"Microsoft YaHei",sans-serif;color:#e9e9e9;font-size:31px;margin-top:8px}
    ${SENSITIVE_MASK_CSS}
  </style></head><body><main class="page" data-layout="${layout.name}"><section class="comments">${cards}</section></main></body></html>`;
}

export async function fitHtmlContent(page: Page) {
  return page.evaluate(() => {
    const sourceCard = document.querySelector<HTMLElement>(".source-card");
    if (sourceCard) {
      const body = sourceCard.querySelector<HTMLElement>("p");
      const heading = sourceCard.querySelector<HTMLElement>("h1");
      const identity = sourceCard.querySelector<HTMLElement>(".identity");
      if (body && heading && identity) {
        let bodySize = Number.parseFloat(getComputedStyle(body).fontSize);
        while (sourceCard.scrollHeight > sourceCard.clientHeight && bodySize > 8) {
          bodySize -= 1;
          body.style.fontSize = `${bodySize}px`;
          heading.style.fontSize = `${Math.max(13, bodySize + 8)}px`;
          identity.style.fontSize = `${Math.max(12, bodySize)}px`;
        }
        if (sourceCard.scrollHeight > sourceCard.clientHeight) return false;
      }
    }

    for (const card of document.querySelectorAll<HTMLElement>(".ptt-comment,.x-comment")) {
      const body = card.querySelector<HTMLElement>("p");
      const author = card.querySelector<HTMLElement>(".comment-author,.x-meta");
      if (!body || !author) continue;
      let bodySize = Number.parseFloat(getComputedStyle(body).fontSize);
      while (card.scrollHeight > card.clientHeight && bodySize > 12) {
        bodySize -= 1;
        body.style.fontSize = `${bodySize}px`;
        author.style.fontSize = `${Math.max(12, bodySize - 6)}px`;
      }
      if (card.scrollHeight > card.clientHeight) return false;
    }

    const comments = document.querySelector<HTMLElement>(".comments");
    if (comments && comments.scrollHeight > comments.clientHeight) {
      const bodies = Array.from(comments.querySelectorAll<HTMLElement>(".ptt-comment p,.x-comment p"));
      const authors = Array.from(comments.querySelectorAll<HTMLElement>(".comment-author,.x-meta"));
      while (comments.scrollHeight > comments.clientHeight) {
        const canShrink = bodies.some((body) => Number.parseFloat(getComputedStyle(body).fontSize) > 12);
        if (!canShrink) break;
        for (const body of bodies) {
          const size = Number.parseFloat(getComputedStyle(body).fontSize);
          body.style.fontSize = `${Math.max(12, size - 1)}px`;
        }
        for (const author of authors) {
          const size = Number.parseFloat(getComputedStyle(author).fontSize);
          author.style.fontSize = `${Math.max(12, size - 1)}px`;
        }
      }
      if (comments.scrollHeight > comments.clientHeight) return false;
    }
    return true;
  });
}

interface CommentPageMeasurement {
  fits: boolean;
  usedHeight: number;
}

async function measureCommentPage(
  page: Page,
  candidate: Candidate,
  comments: Candidate["replies"],
  screening: SensitiveMaskingConfig,
  layout: VideoLayout,
): Promise<CommentPageMeasurement> {
  await page.setContent(buildCommentPageHtml(candidate, comments, screening, layout), {
    waitUntil: "load",
  });
  return page.evaluate(() => {
    const container = document.querySelector<HTMLElement>(".comments");
    const cards = Array.from(document.querySelectorAll<HTMLElement>(".ptt-comment,.x-comment"));
    if (!container || cards.length === 0) return { fits: true, usedHeight: 0 };
    const containerBox = container.getBoundingClientRect();
    const lastCardBox = cards.at(-1)!.getBoundingClientRect();
    return {
      fits: container.scrollHeight <= container.clientHeight,
      usedHeight: lastCardBox.bottom - containerBox.top,
    };
  });
}

export async function paginateCommentsForLayout(
  page: Page,
  candidate: Candidate,
  comments: Candidate["replies"],
  screening: SensitiveMaskingConfig,
  layout: VideoLayout,
  landscapePageSize: number,
) {
  if (layout.name === "landscape") return paginateComments(comments, landscapePageSize);

  const limited = comments.slice(0, MAX_VIDEO_COMMENTS);
  const pageSize = Math.max(1, Math.floor(landscapePageSize));
  const maximumItemsPerPage = Math.min(20, Math.max(pageSize, pageSize * 2));
  const pages: Candidate["replies"][] = [];
  let currentPage: Candidate["replies"] = [];

  for (const comment of limited) {
    if (currentPage.length >= maximumItemsPerPage) {
      pages.push(currentPage);
      currentPage = [];
    }
    const proposedPage = [...currentPage, comment];
    const measurement = await measureCommentPage(
      page,
      candidate,
      proposedPage,
      screening,
      layout,
    );
    if (measurement.fits || currentPage.length === 0) {
      currentPage = proposedPage;
    } else {
      pages.push(currentPage);
      currentPage = [comment];
    }
  }
  if (currentPage.length > 0) pages.push(currentPage);

  const seenPartitions = new Set<string>();
  for (let pass = 0; pass < MAX_VIDEO_COMMENTS; pass += 1) {
    const partition = pages.map((commentsPage) => commentsPage.length).join(",");
    if (seenPartitions.has(partition)) break;
    seenPartitions.add(partition);
    let changed = false;

    for (let index = 0; index < pages.length - 1; index += 1) {
      const left = pages[index];
      const right = pages[index + 1];
      const leftMeasurement = await measureCommentPage(
        page,
        candidate,
        left,
        screening,
        layout,
      );
      const rightMeasurement = await measureCommentPage(
        page,
        candidate,
        right,
        screening,
        layout,
      );
      const currentDifference = Math.abs(leftMeasurement.usedHeight - rightMeasurement.usedHeight);
      let proposedLeft: Candidate["replies"];
      let proposedRight: Candidate["replies"];

      if (leftMeasurement.usedHeight > rightMeasurement.usedHeight && left.length > 1) {
        proposedLeft = left.slice(0, -1);
        proposedRight = [left.at(-1)!, ...right];
      } else if (rightMeasurement.usedHeight > leftMeasurement.usedHeight && right.length > 1) {
        proposedLeft = [...left, right[0]];
        proposedRight = right.slice(1);
      } else {
        continue;
      }

      const proposedLeftMeasurement = await measureCommentPage(
        page,
        candidate,
        proposedLeft,
        screening,
        layout,
      );
      const proposedRightMeasurement = await measureCommentPage(
        page,
        candidate,
        proposedRight,
        screening,
        layout,
      );
      const proposedDifference = Math.abs(
        proposedLeftMeasurement.usedHeight - proposedRightMeasurement.usedHeight,
      );
      if (
        proposedLeftMeasurement.fits
        && proposedRightMeasurement.fits
        && proposedDifference + 1 < currentDifference
      ) {
        pages[index] = proposedLeft;
        pages[index + 1] = proposedRight;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return pages;
}

function numericSetting(value: string | undefined, fallback: number, minimum: number, maximum: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
}

export function configuredMusicPath(platform: Candidate["platform"]) {
  const platformSetting =
    platform === "ptt"
      ? process.env.PTT_BACKGROUND_MUSIC_PATH?.trim()
      : process.env.X_BACKGROUND_MUSIC_PATH?.trim();
  const setting = platformSetting || process.env.BACKGROUND_MUSIC_PATH?.trim();
  if (setting) {
    const resolved = path.isAbsolute(setting)
      ? setting
      : path.resolve(/* turbopackIgnore: true */ process.cwd(), setting);
    if (existsSync(resolved)) return resolved;
  }
  if (platform !== "ptt") return undefined;
  const bundledPttMusic = path.resolve(
    /* turbopackIgnore: true */ process.cwd(),
    DEFAULT_PTT_MUSIC_PATH,
  );
  return existsSync(bundledPttMusic) ? bundledPttMusic : undefined;
}

function backgroundMusicArgs(duration: number, volume: number, platform: Candidate["platform"]) {
  const customMusicPath = configuredMusicPath(platform);
  const fadeOutStart = Math.max(0, duration - 1.2);
  const audioFilter = `volume=${volume},afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart}:d=1.2`;
  if (customMusicPath) {
    return {
      inputs: ["-stream_loop", "-1", "-i", customMusicPath],
      filter: `[1:a]${audioFilter}[music]`,
      source: "custom" as const,
    };
  }

  const ambientExpression = [
    "0.10*sin(2*PI*110*t)*(0.72+0.28*sin(2*PI*0.10*t))",
    "0.045*sin(2*PI*164.81*t)",
    "0.035*sin(2*PI*220*t)",
    "0.025*sin(2*PI*329.63*t)",
  ].join("+");
  return {
    inputs: ["-f", "lavfi", "-i", `aevalsrc=${ambientExpression}:s=44100:d=${duration}`],
    filter: `[1:a]aformat=channel_layouts=stereo,lowpass=f=2200,${audioFilter}[music]`,
    source: "built-in" as const,
  };
}

function concatFileLine(filePath: string) {
  return `file '${filePath.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`;
}

export function buildVideoTimelineEntries(
  sourceImagePaths: string[],
  sourcePageDurations: number[],
  commentImagePaths: string[],
  commentPageDurations: number[],
) {
  const entries = [
    ...sourceImagePaths.flatMap((sourcePath, index) => [
      concatFileLine(sourcePath),
      `duration ${sourcePageDurations[index] ?? 0}`,
    ]),
    ...commentImagePaths.flatMap((commentPath, index) => [
      concatFileLine(commentPath),
      `duration ${commentPageDurations[index] ?? 0}`,
    ]),
  ];
  const lastImagePath = commentImagePaths.at(-1) ?? sourceImagePaths.at(-1);
  if (lastImagePath) entries.push(concatFileLine(lastImagePath));
  return entries;
}

export async function renderCandidate(candidateId: string) {
  const candidate = getCandidate(candidateId);
  if (!candidate) throw new Error("候选内容不存在");
  updateCandidate(candidateId, { status: "rendering" });
  const screening = loadSensitiveMaskingConfig();

  const publicDir = path.join(process.cwd(), "public", "generated", candidateId);
  mkdirSync(publicDir, { recursive: true });
  rmSync(path.join(publicDir, "narration.txt"), { force: true });
  rmSync(path.join(publicDir, "narration.wav"), { force: true });

  const commentsPerPage = Math.round(numericSetting(
    candidate.platform === "ptt" ? process.env.PTT_COMMENTS_PER_PAGE : process.env.X_COMMENTS_PER_PAGE,
    candidate.platform === "ptt" ? DEFAULT_PTT_COMMENTS_PER_PAGE : DEFAULT_X_COMMENTS_PER_PAGE,
    1,
    20,
  ));
  const variants = Object.values(VIDEO_LAYOUTS).map((layout) => {
    const suffix = layout.name === "portrait" ? "-vertical" : "";
    const commentsDir = path.join(publicDir, `comments${suffix}`);
    const sourcePagesDir = path.join(publicDir, `source-pages${suffix}`);
    rmSync(commentsDir, { recursive: true, force: true });
    rmSync(sourcePagesDir, { recursive: true, force: true });
    mkdirSync(commentsDir, { recursive: true });
    mkdirSync(sourcePagesDir, { recursive: true });
    return {
      layout,
      sourcePath: path.join(publicDir, `source${suffix}.png`),
      posterPath: path.join(publicDir, `poster${suffix}.png`),
      videoPath: path.join(publicDir, `video${suffix}.mp4`),
      commentsDir,
      sourcePagesDir,
      timelinePath: path.join(publicDir, `timeline${suffix}.txt`),
      sourcePageTexts: [] as string[],
      sourceImagePaths: [] as string[],
      sourcePageDurations: [] as number[],
      commentPages: [] as Candidate["replies"][],
      commentPageDurations: [] as number[],
      sourcePageSeconds: 0,
      duration: 0,
    };
  });

  const browser = await launchBrowser();
  try {
    for (const variant of variants) {
      const viewport = { width: variant.layout.width, height: variant.layout.height };
      const posterPage = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      if (candidate.platform === "ptt") {
        variant.sourcePageTexts = await paginatePttSourceForLayout(
          posterPage,
          candidate,
          screening,
          variant.layout,
        );
        for (const [index, sourceText] of variant.sourcePageTexts.entries()) {
          const baseline = PTT_SOURCE_BODY_BASE_SIZE[variant.layout.name];
          const maximum = variant.sourcePageTexts.length === 1
            ? PTT_SOURCE_BODY_MAX_SIZE[variant.layout.name]
            : baseline;
          await posterPage.setContent(
            buildPttSourcePageHtml(
              candidate,
              sourceText,
              screening,
              variant.layout,
              index === 0,
              baseline,
            ),
            { waitUntil: "load" },
          );
          const frame = await fitPttSourceFrame(posterPage, maximum, baseline);
          if (!frame || !isContentWithinFrame(frame)) {
            throw new Error(`${variant.layout.name} 第 ${index + 1} 页原帖无法完整排版`);
          }
          const imagePath = index === 0
            ? variant.posterPath
            : path.join(
              variant.sourcePagesDir,
              `source-${String(index + 1).padStart(3, "0")}.png`,
            );
          await posterPage.screenshot({ path: imagePath });
          variant.sourceImagePaths.push(imagePath);
        }
      } else {
        const sourcePage = await browser.newPage({ viewport, locale: "zh-CN" });
        const captured = await captureSource(
          sourcePage,
          candidate,
          variant.sourcePath,
          screening,
          variant.layout,
        );
        await sourcePage.close();
        const capturedImage = captured
          ? `data:image/png;base64,${readFileSync(variant.sourcePath).toString("base64")}`
          : undefined;
        await posterPage.setContent(
          buildPosterHtml(candidate, screening, capturedImage, variant.layout),
          { waitUntil: "load" },
        );
        if (!await fitHtmlContent(posterPage)) {
          throw new Error(`${variant.layout.name} 原帖内容过长，无法在不裁切的前提下排版`);
        }
        await posterPage.screenshot({ path: variant.posterPath });
        variant.sourcePageTexts = [candidate.originalText.replace(/\n--\s*$/u, "").trim()];
        variant.sourceImagePaths = [variant.posterPath];
      }

      variant.commentPages = await paginateCommentsForLayout(
        posterPage,
        candidate,
        candidate.replies,
        screening,
        variant.layout,
        commentsPerPage,
      );
      for (const [index, comments] of variant.commentPages.entries()) {
        await posterPage.setContent(
          buildCommentPageHtml(candidate, comments, screening, variant.layout),
          { waitUntil: "load" },
        );
        if (!await fitHtmlContent(posterPage)) {
          throw new Error(`${variant.layout.name} 第 ${index + 1} 页评论过长，无法完整排版`);
        }
        await posterPage.screenshot({
          path: path.join(variant.commentsDir, `comment-${String(index + 1).padStart(3, "0")}.png`),
        });
      }
      await posterPage.close();
    }
  } finally {
    await browser.close();
  }

  const localFfmpegPath = path.join(
    process.cwd(),
    "node_modules",
    "ffmpeg-static",
    process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg",
  );
  const resolvedFfmpegPath = existsSync(localFfmpegPath) ? localFfmpegPath : ffmpegPath;
  if (!resolvedFfmpegPath) throw new Error("FFmpeg 尚未安装");
  const sourcePageMinimumSeconds = numericSetting(
    process.env.SOURCE_PAGE_SECONDS,
    DEFAULT_SOURCE_PAGE_SECONDS,
    1,
    30,
  );
  const commentPageMinimumSeconds = numericSetting(
    process.env.COMMENT_PAGE_SECONDS,
    DEFAULT_COMMENT_PAGE_SECONDS,
    1,
    30,
  );
  const charactersPerSecond = numericSetting(
    process.env.READING_CHARACTERS_PER_SECOND,
    DEFAULT_READING_CHARACTERS_PER_SECOND,
    1,
    60,
  );
  const sourcePageMaximumSeconds = numericSetting(
    process.env.SOURCE_PAGE_MAX_SECONDS,
    DEFAULT_SOURCE_PAGE_MAX_SECONDS,
    sourcePageMinimumSeconds,
    120,
  );
  const commentPageMaximumSeconds = numericSetting(
    process.env.COMMENT_PAGE_MAX_SECONDS,
    DEFAULT_COMMENT_PAGE_MAX_SECONDS,
    commentPageMinimumSeconds,
    60,
  );
  const maximumVideoSeconds = numericSetting(
    process.env.VIDEO_MAX_SECONDS,
    DEFAULT_VIDEO_MAX_SECONDS,
    1,
    DEFAULT_VIDEO_MAX_SECONDS,
  );
  for (const variant of variants) {
    const preferredSourcePageDurations = variant.sourcePageTexts.map((sourceText, index) => (
      calculateReadingPageDuration(
        index === 0 ? [candidate.title, sourceText] : [sourceText],
        {
          charactersPerSecond,
          baseSeconds: 1.5,
          perAdditionalItemSeconds: 0,
          minimumSeconds: sourcePageMinimumSeconds,
          maximumSeconds: sourcePageMaximumSeconds,
        },
      )
    ));
    const preferredSourcePageSeconds = preferredSourcePageDurations.reduce(
      (total, seconds) => total + seconds,
      0,
    );
    const preferredCommentPageDurations = variant.commentPages.map((comments) => (
      calculateReadingPageDuration(
        comments.map((reply) => candidate.platform === "ptt"
          ? reply.originalText
          : `${reply.originalText}\n${reply.translatedText ?? ""}`),
        {
          charactersPerSecond,
          baseSeconds: 1.5,
          perAdditionalItemSeconds: 0.35,
          minimumSeconds: commentPageMinimumSeconds,
          maximumSeconds: commentPageMaximumSeconds,
        },
      )
    ));
    const schedule = limitVideoPageDurations(
      preferredSourcePageSeconds,
      preferredCommentPageDurations,
      maximumVideoSeconds,
    );
    variant.sourcePageSeconds = schedule.sourcePageSeconds;
    variant.sourcePageDurations = distributePageDuration(
      preferredSourcePageDurations,
      schedule.sourcePageSeconds,
    );
    variant.commentPageDurations = schedule.commentPageSeconds;
    variant.duration = schedule.duration;
  }
  const volume = numericSetting(process.env.BACKGROUND_MUSIC_VOLUME, DEFAULT_MUSIC_VOLUME, 0, 1);
  let musicSource: "custom" | "built-in" = "built-in";
  for (const variant of variants) {
    const commentImagePaths = Array.from(
      { length: variant.commentPages.length },
      (_, index) => path.join(
        variant.commentsDir,
        `comment-${String(index + 1).padStart(3, "0")}.png`,
      ),
    );
    const timelineEntries = buildVideoTimelineEntries(
      variant.sourceImagePaths,
      variant.sourcePageDurations,
      commentImagePaths,
      variant.commentPageDurations,
    );
    writeFileSync(variant.timelinePath, `${timelineEntries.join("\n")}\n`, { encoding: "utf8" });
    const music = backgroundMusicArgs(variant.duration, volume, candidate.platform);
    musicSource = music.source;
    const args = [
      "-y", "-f", "concat", "-safe", "0", "-i", variant.timelinePath,
      ...music.inputs,
      "-filter_complex", music.filter,
      "-map", "0:v:0", "-map", "[music]",
      "-t", String(variant.duration), "-c:v", "libx264", "-tune", "stillimage",
      "-c:a", "aac", "-b:a", "160k", "-pix_fmt", "yuv420p", "-r", "30",
      "-movflags", "+faststart", variant.videoPath,
    ];
    await run(resolvedFfmpegPath, args);
  }

  const screenshotPublic = `/generated/${candidateId}/poster.png`;
  const videoPublic = `/generated/${candidateId}/video.mp4`;
  const verticalScreenshotPublic = `/generated/${candidateId}/poster-vertical.png`;
  const verticalVideoPublic = `/generated/${candidateId}/video-vertical.mp4`;
  const landscapeVariant = variants.find((variant) => variant.layout.name === "landscape")!;
  const portraitVariant = variants.find((variant) => variant.layout.name === "portrait")!;
  updateCandidate(candidateId, {
    status: "rendered",
    screenshotPath: screenshotPublic,
    videoPath: videoPublic,
    verticalScreenshotPath: verticalScreenshotPublic,
    verticalVideoPath: verticalVideoPublic,
  });
  return {
    screenshotPath: screenshotPublic,
    videoPath: videoPublic,
    verticalScreenshotPath: verticalScreenshotPublic,
    verticalVideoPath: verticalVideoPublic,
    hasAudio: true,
    audioMode: "background_music" as const,
    musicSource,
    duration: landscapeVariant.duration,
    verticalDuration: portraitVariant.duration,
    sourcePageSeconds: landscapeVariant.sourcePageSeconds,
    verticalSourcePageSeconds: portraitVariant.sourcePageSeconds,
    sourcePages: landscapeVariant.sourcePageTexts.length,
    verticalSourcePages: portraitVariant.sourcePageTexts.length,
    commentPageDurations: landscapeVariant.commentPageDurations,
    verticalCommentPageDurations: portraitVariant.commentPageDurations,
    commentCount: Math.min(candidate.replies.length, 100),
    commentPages: landscapeVariant.commentPages.length,
    verticalCommentPages: portraitVariant.commentPages.length,
  };
}
