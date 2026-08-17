import assert from "node:assert/strict";
import test from "node:test";

import type { Topic } from "../lib/types";

type PttAdapterModule = {
  parsePttHotBoards?: (html: string) => Array<{ name: string; topic: Topic }>;
  isUsefulPttEntry?: (title: string) => boolean;
  selectPttBoardEntry?: (
    html: string,
    options: { minimumForumHeat: number; excludedExternalIds: ReadonlySet<string> },
  ) => {
    title: string;
    href: string;
    externalId: string;
    forumHeat: number;
  } | undefined;
};

test("PTT 热门看板解析会保留白名单之外的全部看板并去重", async () => {
  const adapter = await import("../lib/adapters/ptt") as PttAdapterModule;
  assert.equal(typeof adapter.parsePttHotBoards, "function", "应提供热门看板解析器");
  const html = `
    <div class="b-ent"><a class="board" href="/bbs/Gossiping/index.html"><div class="board-name">Gossiping</div></a></div>
    <div class="b-ent"><a class="board" href="/bbs/Stock/index.html"><div class="board-name">Stock</div></a></div>
    <div class="b-ent"><a class="board" href="/bbs/C_Chat/index.html"><div class="board-name">C_Chat</div></a></div>
    <div class="b-ent"><a class="board" href="/bbs/Gossiping/index.html"><div class="board-name">Gossiping</div></a></div>
    <div class="b-ent"><a class="board" href="/bbs/MobileComm/index.html"><div class="board-name">MobileComm</div></a></div>
  `;

  assert.deepEqual(adapter.parsePttHotBoards!(html), [
    { name: "Gossiping", topic: "general" },
    { name: "Stock", topic: "general" },
    { name: "C_Chat", topic: "gaming" },
    { name: "MobileComm", topic: "tech" },
  ]);
});

test("PTT 热门看板中的普通标题不再要求科技或游戏关键词", async () => {
  const adapter = await import("../lib/adapters/ptt") as PttAdapterModule;
  assert.equal(typeof adapter.isUsefulPttEntry, "function", "应提供统一标题过滤器");

  assert.equal(adapter.isUsefulPttEntry!("[閒聊] 芙莉蓮今天也很可愛"), true);
  assert.equal(adapter.isUsefulPttEntry!("[公告] 看板規則"), false);
  assert.equal(adapter.isUsefulPttEntry!("[情報] 限時折扣碼分享"), false);
});

test("PTT 正文抓取前先排除已见帖子和低论坛热度帖子", async () => {
  const adapter = await import("../lib/adapters/ptt") as PttAdapterModule;
  assert.equal(typeof adapter.selectPttBoardEntry, "function");
  const html = `
    <div class="r-ent"><div class="nrec"><span>爆</span></div><div class="title"><a href="/bbs/Gossiping/M.seen.html">已发布高热帖</a></div></div>
    <div class="r-ent"><div class="nrec"><span>9</span></div><div class="title"><a href="/bbs/Gossiping/M.low.html">论坛热度不足</a></div></div>
    <div class="r-ent"><div class="nrec"><span>12</span></div><div class="title"><a href="/bbs/Gossiping/M.keep.html">应进入评论精算</a></div></div>
  `;

  assert.deepEqual(adapter.selectPttBoardEntry!(html, {
    minimumForumHeat: 10,
    excludedExternalIds: new Set(["M.seen"]),
  }), {
    title: "应进入评论精算",
    href: "/bbs/Gossiping/M.keep.html",
    externalId: "M.keep",
    forumHeat: 12,
  });
  assert.equal(adapter.selectPttBoardEntry!(html, {
    minimumForumHeat: 13,
    excludedExternalIds: new Set(["M.seen"]),
  }), undefined);
});
