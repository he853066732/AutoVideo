import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";

import { chromium, type Page } from "playwright-core";

import {
  buildCommentPageHtml,
  buildPosterHtml,
  isContentWithinFrame,
  PTT_CAPTURE_REMOVAL_SELECTOR,
  VIDEO_LAYOUTS,
} from "../lib/renderer";
import type { SensitiveMaskingConfig } from "../lib/sensitive-masking";
import type { Candidate } from "../lib/types";

const screening: SensitiveMaskingConfig = { blockedWords: [] };
const longTail = "TAIL-MUST-REMAIN";
const candidate: Candidate = {
  id: "layout-candidate",
  platform: "ptt",
  externalId: "layout-external",
  topic: "tech",
  board: "MobileComm",
  authorName: "layout-user",
  sourceUrl: "https://www.ptt.cc/layout",
  title: "横竖双版测试",
  originalText: `${"完整正文".repeat(240)}${longTail}`,
  translatedText: "繁體中文",
  sourceLanguage: "zh-Hant",
  publishedAt: "2026-08-15T00:00:00.000Z",
  score: 80,
  riskLevel: "low",
  riskReasons: [],
  metrics: {},
  replies: [],
  status: "approved",
  createdAt: "2026-08-15T00:00:00.000Z",
  updatedAt: "2026-08-15T00:00:00.000Z",
};

test("竖屏评论页使用 1080×1920 画布并保留完整评论", () => {
  const longComment = `${"完整評論".repeat(80)}${longTail}`;
  const html = buildCommentPageHtml(
    candidate,
    [{ id: "reply", author: "user", originalText: longComment }],
    screening,
    VIDEO_LAYOUTS.portrait,
  );

  assert.match(html, /width:1080px;height:1920px/);
  assert.match(html, /data-layout="portrait"/);
  assert.match(html, new RegExp(longTail));
});

test("竖屏原帖页重新排版完整正文而不是裁切横屏图", () => {
  const html = buildPosterHtml(candidate, screening, undefined, VIDEO_LAYOUTS.portrait);
  assert.match(html, /width:1080px;height:1920px/);
  assert.match(html, /data-layout="portrait"/);
  assert.match(html, new RegExp(longTail));
});

test("PTT 原帖截图会移除页面顶部蓝条容器", () => {
  assert.match(PTT_CAPTURE_REMOVAL_SELECTOR, /#topbar-container/);
  assert.match(PTT_CAPTURE_REMOVAL_SELECTOR, /#navigation-container/);
});

test("正文缩放后仍溢出时拒绝生成裁切截图", () => {
  assert.equal(isContentWithinFrame({ scrollHeight: 1920, clientHeight: 1920 }), true);
  assert.equal(isContentWithinFrame({ scrollHeight: 1921, clientHeight: 1920 }), false);
});

test("视频时间线先播放全部原帖分页再进入评论", async () => {
  const rendererModule = await import("../lib/renderer") as unknown as {
    buildVideoTimelineEntries?: (
      sourceImagePaths: string[],
      sourcePageDurations: number[],
      commentImagePaths: string[],
      commentPageDurations: number[],
    ) => string[];
  };
  assert.equal(typeof rendererModule.buildVideoTimelineEntries, "function");
  assert.deepEqual(
    rendererModule.buildVideoTimelineEntries!(
      ["source-1.png", "source-2.png"],
      [5, 6],
      ["comment-1.png"],
      [4],
    ),
    [
      "file 'source-1.png'",
      "duration 5",
      "file 'source-2.png'",
      "duration 6",
      "file 'comment-1.png'",
      "duration 4",
      "file 'comment-1.png'",
    ],
  );
});

test("竖屏原帖会在不溢出的前提下放大并填充主要画布", async (t) => {
  const executablePath = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find(existsSync);
  if (!executablePath) {
    t.skip("本机没有 Chrome 或 Edge，跳过浏览器布局断言");
    return;
  }
  const rendererModule = await import("../lib/renderer") as unknown as {
    fitPttSourceFrame?: (
      page: Page,
      maximumBodyFontSize: number,
    ) => Promise<{
      scrollHeight: number;
      clientHeight: number;
      contentBottom: number;
      bodyFontSize: number;
    } | undefined>;
  };
  assert.equal(typeof rendererModule.fitPttSourceFrame, "function");

  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await page.setContent(`<!doctype html><style>
      *{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;overflow:hidden}
      #main-content{width:1080px;height:1920px;padding:30px 42px 36px;overflow:hidden;line-height:1.42}
      .codex-post-identity{font-size:18px;line-height:1.2;margin-bottom:10px}
      .codex-post-title{font-size:21px;line-height:1.35;margin-bottom:18px}
      .codex-post-body{font-size:18px;line-height:1.42;white-space:pre-wrap;overflow-wrap:anywhere}
    </style><main id="main-content">
      <div class="codex-post-identity">layout-user</div>
      <div class="codex-post-title">中等长度竖屏排版测试</div>
      <div class="codex-post-body">${"這是一段需要完整顯示並充分利用竖屏高度的正文內容。".repeat(30)}</div>
    </main>`);
    const fitted = await rendererModule.fitPttSourceFrame!(page, 52);

    assert.ok(fitted);
    assert.ok(fitted.scrollHeight <= fitted.clientHeight);
    assert.ok(
      fitted.contentBottom / fitted.clientHeight >= 0.7,
      `正文底部只到画布的 ${Math.round(fitted.contentBottom / fitted.clientHeight * 100)}%`,
    );
    assert.ok(fitted.bodyFontSize > 18);
  } finally {
    await browser.close();
  }
});

test("长原帖按横竖画布分页并保持可读字号", async (t) => {
  const executablePath = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find(existsSync);
  if (!executablePath) {
    t.skip("本机没有 Chrome 或 Edge，跳过浏览器布局断言");
    return;
  }

  const rendererModule = await import("../lib/renderer") as unknown as {
    buildPttSourcePageHtml?: (
      candidate: Candidate,
      bodyText: string,
      screening: SensitiveMaskingConfig,
      layout: typeof VIDEO_LAYOUTS.landscape,
      showHeader: boolean,
      bodyFontSize: number,
    ) => string;
    paginatePttSourceForLayout?: (
      page: Page,
      candidate: Candidate,
      screening: SensitiveMaskingConfig,
      layout: typeof VIDEO_LAYOUTS.landscape,
    ) => Promise<string[]>;
  };
  assert.equal(typeof rendererModule.buildPttSourcePageHtml, "function");
  assert.equal(typeof rendererModule.paginatePttSourceForLayout, "function");

  const longSourceText = Array.from({ length: 72 }, (_, index) => (
    index % 6 === 0
      ? `│${String(index + 1).padStart(2, "0")}│████████████████████│MKOI│NAVI│G2│FNC│`
      : `第${index + 1}行賽事資訊，完整保留原帖內容並在可讀字號下換頁。`
  )).join("\n");
  const longCandidate = { ...candidate, originalText: longSourceText };
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    for (const [layout, minimumFontSize] of [
      [VIDEO_LAYOUTS.landscape, 36],
      [VIDEO_LAYOUTS.portrait, 42],
    ] as const) {
      const page = await browser.newPage({ viewport: { width: layout.width, height: layout.height } });
      const pages = await rendererModule.paginatePttSourceForLayout!(
        page,
        longCandidate,
        screening,
        layout,
      );

      assert.ok(pages.length > 1, `${layout.name} 长正文应生成多页`);
      assert.equal(pages.join(""), longSourceText);
      for (const [index, sourceText] of pages.entries()) {
        await page.setContent(rendererModule.buildPttSourcePageHtml!(
          longCandidate,
          sourceText,
          screening,
          layout,
          index === 0,
          minimumFontSize,
        ));
        const measurement = await page.locator("#main-content").evaluate((main) => {
          const body = main.querySelector<HTMLElement>(".codex-post-body")!;
          return {
            scrollHeight: main.scrollHeight,
            clientHeight: main.clientHeight,
            bodyFontSize: Number.parseFloat(getComputedStyle(body).fontSize),
          };
        });
        assert.ok(measurement.scrollHeight <= measurement.clientHeight);
        assert.ok(measurement.bodyFontSize >= minimumFontSize);
        assert.equal(await page.locator(".codex-post-title").count(), index === 0 ? 1 : 0);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test("短原帖保持单页", async (t) => {
  const executablePath = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find(existsSync);
  if (!executablePath) {
    t.skip("本机没有 Chrome 或 Edge，跳过浏览器布局断言");
    return;
  }
  const rendererModule = await import("../lib/renderer") as unknown as {
    paginatePttSourceForLayout?: (
      page: Page,
      candidate: Candidate,
      screening: SensitiveMaskingConfig,
      layout: typeof VIDEO_LAYOUTS.landscape,
    ) => Promise<string[]>;
  };
  assert.equal(typeof rendererModule.paginatePttSourceForLayout, "function");

  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: VIDEO_LAYOUTS.landscape });
    const pages = await rendererModule.paginatePttSourceForLayout!(
      page,
      { ...candidate, originalText: "第一行短正文。\n第二行短正文。" },
      screening,
      VIDEO_LAYOUTS.landscape,
    );
    assert.deepEqual(pages, ["第一行短正文。\n第二行短正文。"]);
  } finally {
    await browser.close();
  }
});

test("竖屏少量评论紧凑排列", async (t) => {
  const executablePath = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find(existsSync);
  if (!executablePath) {
    t.skip("本机没有 Chrome 或 Edge，跳过浏览器布局断言");
    return;
  }

  const html = buildCommentPageHtml(
    candidate,
    [
      { id: "reply-1", author: "user-1", originalText: "第一条短评论" },
      { id: "reply-2", author: "user-2", originalText: "第二条短评论" },
      { id: "reply-3", author: "user-3", originalText: "第三条短评论" },
    ],
    screening,
    VIDEO_LAYOUTS.portrait,
  );
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await page.setContent(html);
    const boxes = await page.locator(".ptt-comment").evaluateAll((cards) => cards.map((card) => {
      const box = card.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, height: box.height };
    }));

    assert.equal(boxes.length, 3);
    assert.ok(boxes[0].height < 260, `首条评论高度不应被拉伸，实际为 ${boxes[0].height}px`);
    assert.ok(boxes[1].top - boxes[0].bottom <= 2, "相邻评论之间不应出现大段空白");
    assert.ok(boxes[2].bottom < 800, `三条短评论应集中在页面上部，实际底部为 ${boxes[2].bottom}px`);
  } finally {
    await browser.close();
  }
});

test("竖屏按实际画布容量增加评论数并均衡末页", async (t) => {
  const executablePath = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find(existsSync);
  if (!executablePath) {
    t.skip("本机没有 Chrome 或 Edge，跳过浏览器布局断言");
    return;
  }

  const rendererModule = await import("../lib/renderer") as unknown as {
    paginateCommentsForLayout?: (
      page: Page,
      candidate: Candidate,
      comments: Candidate["replies"],
      screening: SensitiveMaskingConfig,
      layout: typeof VIDEO_LAYOUTS.portrait,
      landscapePageSize: number,
    ) => Promise<Candidate["replies"][]>;
  };
  assert.equal(
    typeof rendererModule.paginateCommentsForLayout,
    "function",
    "渲染器应按实际画布容量分别计算横竖版评论分页",
  );

  const comments = Array.from({ length: 21 }, (_, index) => ({
    id: `capacity-reply-${index}`,
    author: `capacity-user-${index}`,
    originalText: `第${index + 1}条短评论，测试竖屏还能继续容纳多少内容。`,
  }));
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    const pages = await rendererModule.paginateCommentsForLayout!(
      page,
      candidate,
      comments,
      screening,
      VIDEO_LAYOUTS.portrait,
      6,
    );

    assert.ok(pages[0].length >= 9, `首屏应多于固定的6条，实际为 ${pages[0].length} 条`);
    assert.deepEqual(pages.flat().map((comment) => comment.id), comments.map((comment) => comment.id));
    assert.ok(
      Math.abs(pages.at(-2)!.length - pages.at(-1)!.length) <= 1,
      `末两页应均衡，实际为 ${pages.at(-2)!.length} 条和 ${pages.at(-1)!.length} 条`,
    );

    for (const commentsPage of pages) {
      await page.setContent(buildCommentPageHtml(
        candidate,
        commentsPage,
        screening,
        VIDEO_LAYOUTS.portrait,
      ));
      const dimensions = await page.locator(".comments").evaluate((element) => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
      }));
      assert.ok(dimensions.scrollHeight <= dimensions.clientHeight);
    }
  } finally {
    await browser.close();
  }
});

test("竖屏长评论适配后不会溢出画布", async (t) => {
  const executablePath = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].find(existsSync);
  if (!executablePath) {
    t.skip("本机没有 Chrome 或 Edge，跳过浏览器布局断言");
    return;
  }

  const rendererModule = await import("../lib/renderer");
  const fitHtmlContent = (rendererModule as unknown as {
    fitHtmlContent?: (page: Page) => Promise<boolean>;
  }).fitHtmlContent;
  assert.equal(typeof fitHtmlContent, "function", "渲染器应暴露真实的画布适配逻辑供集成验证");

  const html = buildCommentPageHtml(
    candidate,
    Array.from({ length: 6 }, (_, index) => ({
      id: `long-reply-${index}`,
      author: `long-user-${index}`,
      originalText: `${index + 1}：${"這是一段需要完整顯示的較長評論".repeat(14)}`,
    })),
    screening,
    VIDEO_LAYOUTS.portrait,
  );
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await page.setContent(html);
    assert.equal(await fitHtmlContent!(page), true);
    const dimensions = await page.locator(".comments").evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    assert.ok(
      dimensions.scrollHeight <= dimensions.clientHeight,
      `评论总高度 ${dimensions.scrollHeight}px 不应超过画布 ${dimensions.clientHeight}px`,
    );
  } finally {
    await browser.close();
  }
});
