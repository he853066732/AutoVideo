import { getDatabase, insertCandidate } from "./database";
import type { CandidateInput } from "./types";
import { isContentSourceEnabled } from "./source-policy";

function minutesAgo(minutes: number) {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

const demoCandidates: CandidateInput[] = [
  {
    platform: "x",
    externalId: "demo-x-oss-2026",
    topic: "tech",
    authorName: "GitHub",
    authorHandle: "@github",
    sourceUrl: "https://x.com/github",
    title: "开源项目发布新的协作功能",
    originalText:
      "A new collaboration workflow is rolling out today. Maintainers can now review changes, compare revisions, and hand work off without leaving the project workspace.",
    translatedText:
      "一套新的协作工作流今天开始上线。维护者现在可以直接在项目工作区内审查改动、比较版本，并将任务交接给其他成员。",
    sourceLanguage: "en",
    publishedAt: minutesAgo(38),
    score: 92,
    riskLevel: "low",
    riskReasons: [],
    metrics: { likes: 8200, reposts: 1600, replies: 420, views: 640000 },
    replies: [
      {
        id: "demo-x-reply-1",
        author: "@dev_notes",
        originalText: "This is exactly what small maintainer teams needed.",
        translatedText: "这正是小型维护团队一直需要的功能。",
        engagement: 780,
      },
      {
        id: "demo-x-reply-2",
        author: "@build_daily",
        originalText: "The revision comparison looks especially useful.",
        translatedText: "版本对比功能看起来尤其有用。",
        engagement: 410,
      },
    ],
    isDemo: true,
  },
  {
    platform: "ptt",
    externalId: "demo-ptt-mobilecomm-1",
    topic: "tech",
    board: "MobileComm",
    authorName: "demo_mobile_user",
    sourceUrl: "https://www.ptt.cc/bbs/MobileComm/index.html",
    title: "[討論] 新一代手機的端側 AI 真的有感嗎？",
    originalText:
      "最近幾家廠商都把端側 AI 當成主打功能，但實際用下來，我最常用的還是摘要和相簿搜尋。大家有沒有真正每天都會用的功能？",
    translatedText:
      "最近幾家廠商都把端側 AI 當成主打功能，但實際用下來，我最常用的還是摘要和相簿搜尋。大家有沒有真正每天都會用的功能？",
    sourceLanguage: "zh-TW",
    publishedAt: minutesAgo(54),
    score: 86,
    riskLevel: "low",
    riskReasons: [],
    metrics: { pushes: 98, boos: 3, replies: 126 },
    replies: [
      {
        id: "demo-ptt-reply-1",
        author: "demo_reply_01",
        originalText: "離線語音轉文字很實用，搭車時也能整理錄音。",
        engagement: 28,
      },
      {
        id: "demo-ptt-reply-2",
        author: "demo_reply_02",
        originalText: "相簿自然語言搜尋確實回不去了。",
        engagement: 19,
      },
    ],
    isDemo: true,
  },
  {
    platform: "x",
    externalId: "demo-x-game-patch",
    topic: "gaming",
    authorName: "Northstar Games",
    authorHandle: "@northstargames",
    sourceUrl: "https://x.com",
    title: "热门合作游戏公布大型更新",
    originalText:
      "Patch 2.4 arrives this Friday with cross-save, a new co-op mission, and a reworked matchmaking queue. Full notes are now live.",
    translatedText:
      "2.4版本将在本周五上线，加入跨平台存档、新的合作任务，并重做匹配队列。完整更新说明现已发布。",
    sourceLanguage: "en",
    publishedAt: minutesAgo(72),
    score: 81,
    riskLevel: "low",
    riskReasons: [],
    metrics: { likes: 4300, reposts: 960, replies: 610, views: 380000 },
    replies: [
      {
        id: "demo-game-reply-1",
        author: "@party_queue",
        originalText: "Cross-save is the feature that brings our group back.",
        translatedText: "跨平台存档就是能让我们这群人回坑的功能。",
        engagement: 520,
      },
    ],
    isDemo: true,
  },
  {
    platform: "ptt",
    externalId: "demo-ptt-steam-1",
    topic: "gaming",
    board: "Steam",
    authorName: "demo_steam_user",
    sourceUrl: "https://www.ptt.cc/bbs/Steam/index.html",
    title: "[心得] 小團隊合作遊戲意外比大作耐玩",
    originalText:
      "原本只是週末找朋友隨便玩，結果一連玩了三個晚上。關卡不算多，但隊友之間真的需要溝通，失敗也不會太挫折。",
    translatedText:
      "原本只是週末找朋友隨便玩，結果一連玩了三個晚上。關卡不算多，但隊友之間真的需要溝通，失敗也不會太挫折。",
    sourceLanguage: "zh-TW",
    publishedAt: minutesAgo(103),
    score: 74,
    riskLevel: "low",
    riskReasons: [],
    metrics: { pushes: 61, boos: 1, replies: 75 },
    replies: [
      {
        id: "demo-steam-reply-1",
        author: "demo_reply_03",
        originalText: "四個人剛剛好，五個人開始有人沒事做。",
        engagement: 17,
      },
    ],
    isDemo: true,
  },
];

export function ensureDemoData() {
  const row = getDatabase().prepare("SELECT COUNT(*) AS count FROM source_posts").get() as { count: number };
  if (Number(row.count) > 0) return 0;
  let inserted = 0;
  for (const candidate of demoCandidates.filter((item) => isContentSourceEnabled(item.platform))) {
    if (insertCandidate(candidate)) inserted += 1;
  }
  return inserted;
}

export function resetDemoData() {
  const db = getDatabase();
  db.exec("DELETE FROM publications; DELETE FROM source_posts;");
  return ensureDemoData();
}
