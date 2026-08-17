import { load } from "cheerio";

import { fetchPublicHtml } from "../http-windows";
import {
  calculateMainlandRelevance,
  loadMainlandRelevanceConfig,
} from "../mainland-relevance";
import { getPttMinimumForumHeat } from "../hot-threshold";
import { calculatePttCommentHeat, type PttCommentSignal } from "../scoring";
import type { CandidateInput, SourceReply, Topic } from "../types";

const TECH_BOARDS = new Set(["MobileComm", "PC_Shopping", "iOS", "Soft_Job"]);
const GAMING_BOARDS = new Set(["Steam", "PlayStation", "NSwitch", "LoL", "C_Chat"]);

const PTT_HEADERS = {
  Cookie: "over18=1",
  "User-Agent": "XPTT-Hotspot-Studio/0.1 (local personal tool; low-frequency fetch)",
};

const MAX_ARTICLE_AGE_MINUTES = 72 * 60;

function pushCount(label: string) {
  const value = label.trim();
  if (value === "爆") return 100;
  if (value.startsWith("X")) return -Number(value.slice(1) || 1) * 10;
  return Number(value) || 0;
}

async function fetchArticle(url: string) {
  const $ = load(await fetchPublicHtml(url, {
    cookie: PTT_HEADERS.Cookie,
    userAgent: PTT_HEADERS["User-Agent"],
  }));
  const rawPublishedAt = $(".article-meta-value").last().text().trim();
  const parsedPublishedAt = Date.parse(rawPublishedAt);
  const authorName = $(".article-meta-value").first().text().trim() || "PTT 使用者";
  const replies: SourceReply[] = [];
  const comments: PttCommentSignal[] = [];
  $(".push").each((index, element) => {
    const text = $(element).find(".push-content").text().replace(/^:\s*/, "").trim();
    if (!text) return;
    const author = $(element).find(".push-userid").text().trim() || "PTT 使用者";
    comments.push({ author, text });
    if (replies.length < 100) {
      replies.push({
        id: `ptt-reply-${index}`,
        author,
        originalText: text,
        engagement: 1,
      });
    }
  });
  const main = $("#main-content").clone();
  main.find(".push,.article-metaline,.article-metaline-right,.f2").remove();
  const originalText = main
    .text()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, 2800);
  return {
    originalText,
    authorName,
    replies,
    comments,
    publishedAt: Number.isNaN(parsedPublishedAt) ? new Date().toISOString() : new Date(parsedPublishedAt).toISOString(),
  };
}

function topicForBoard(board: string): Topic {
  if (TECH_BOARDS.has(board)) return "tech";
  if (GAMING_BOARDS.has(board)) return "gaming";
  return "general";
}

export function parsePttHotBoards(html: string): Array<{ name: string; topic: Topic }> {
  const $ = load(html);
  const seen = new Set<string>();
  const boards: Array<{ name: string; topic: Topic }> = [];
  $(".b-ent a.board").each((_, element) => {
    const href = $(element).attr("href") ?? "";
    const hrefMatch = href.match(/^\/bbs\/([A-Za-z0-9_-]+)\/index\.html$/);
    const name = $(element).find(".board-name").text().trim() || hrefMatch?.[1] || "";
    if (!hrefMatch || !/^[A-Za-z0-9_-]+$/.test(name) || seen.has(name)) return;
    seen.add(name);
    boards.push({ name, topic: topicForBoard(name) });
  });
  return boards;
}

export function isUsefulPttEntry(title: string) {
  const decorationCount = [...title].filter((character) => "█◢◤▉▊▌▍▎▏▆".includes(character)).length;
  if (decorationCount >= 3) return false;
  if (/^\[(公告|置底|專區)\]/.test(title)) return false;
  if (/(推廣碼|推广码|招待碼|招待码|折扣碼|折扣码|禮金|礼金|序號分享|序号分享)/i.test(title)) return false;
  return true;
}

function externalIdFromHref(href: string) {
  return href.split("/").pop()?.replace(/\.html(?:\?.*)?$/, "") ?? href;
}

export function selectPttBoardEntry(
  html: string,
  options: {
    minimumForumHeat: number;
    excludedExternalIds: ReadonlySet<string>;
  },
) {
  const $ = load(html);
  return $(".r-ent")
    .toArray()
    .map((entry) => {
      const link = $(entry).find(".title a");
      const href = link.attr("href")?.trim() ?? "";
      return {
        title: link.text().trim(),
        href,
        externalId: externalIdFromHref(href),
        forumHeat: pushCount($(entry).find(".nrec").text()),
      };
    })
    .filter((entry) =>
      entry.href
      && entry.title
      && isUsefulPttEntry(entry.title)
      && !options.excludedExternalIds.has(entry.externalId)
      && (options.minimumForumHeat === 0 || entry.forumHeat >= options.minimumForumHeat),
    )
    .sort((a, b) => b.forumHeat - a.forumHeat)
    .at(0);
}

export async function fetchPttCandidates(options: {
  excludedExternalIds?: ReadonlySet<string>;
  minimumForumHeat?: number;
} = {}): Promise<CandidateInput[]> {
  const output: CandidateInput[] = [];
  const mainlandConfig = loadMainlandRelevanceConfig();
  const excludedExternalIds = options.excludedExternalIds ?? new Set<string>();
  const minimumForumHeat = options.minimumForumHeat ?? getPttMinimumForumHeat();
  const hotBoardsHtml = await fetchPublicHtml("https://www.ptt.cc/bbs/hotboards.html", {
    cookie: PTT_HEADERS.Cookie,
    userAgent: PTT_HEADERS["User-Agent"],
  });
  const work = parsePttHotBoards(hotBoardsHtml);
  if (work.length === 0) throw new Error("PTT 热门看板页未返回有效看板");
  const worker = async () => {
    while (work.length) {
      const board = work.shift();
      if (!board) return;
    try {
      const boardHtml = await fetchPublicHtml(`https://www.ptt.cc/bbs/${board.name}/index.html`, {
        cookie: PTT_HEADERS.Cookie,
        userAgent: PTT_HEADERS["User-Agent"],
      });
      const entry = selectPttBoardEntry(boardHtml, {
        minimumForumHeat,
        excludedExternalIds,
      });
      if (!entry) continue;

      {
        const sourceUrl = new URL(entry.href, "https://www.ptt.cc").toString();
        const article = await fetchArticle(sourceUrl);
        if (!article.originalText) continue;
        const ageMinutes = Math.max(1, (Date.now() - Date.parse(article.publishedAt)) / 60_000);
        if (ageMinutes > MAX_ARTICLE_AGE_MINUTES) continue;
        const commentHeat = calculatePttCommentHeat({
          comments: article.comments,
          ageMinutes,
        });
        const mainlandRelevance = calculateMainlandRelevance(
          { title: entry.title, body: article.originalText },
          mainlandConfig.keywords,
        );
        output.push({
          platform: "ptt",
          externalId: entry.externalId,
          topic: board.topic,
          board: board.name,
          authorName: article.authorName,
          sourceUrl,
          title: entry.title,
          originalText: article.originalText,
          translatedText: article.originalText,
          sourceLanguage: "zh-TW",
          publishedAt: article.publishedAt,
          score: commentHeat.score,
          riskLevel: "low",
          riskReasons: [],
          metrics: {
            pushes: Math.max(0, entry.forumHeat),
            boos: Math.max(0, -entry.forumHeat),
            forumHeat: entry.forumHeat,
            replies: commentHeat.totalComments,
            hotScore: commentHeat.score,
            mainlandRelevance,
            uniqueCommenters: commentHeat.uniqueCommenters,
            commentsPerHour: commentHeat.commentsPerHour,
            averageCommentLength: commentHeat.averageCommentLength,
            commentRepetitionRate: commentHeat.repetitionRate,
            commentHeatVersion: 1,
          },
          replies: article.replies,
        });
      }
    } catch {
      // A single board failure must not stop the remaining scan.
    }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return output.sort((a, b) =>
    b.score - a.score
    || (b.metrics.mainlandRelevance ?? 0) - (a.metrics.mainlandRelevance ?? 0)
    || Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
  );
}
