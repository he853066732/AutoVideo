import assert from "node:assert/strict";
import test from "node:test";

import type { PublicationPlatform } from "../lib/types";
import type { Candidate } from "../lib/types";

type PackagingModule = {
  cleanSourceTitle?: (value: string) => string;
  maskPublishTitle?: (value: string, blockedWords: string[]) => string;
  buildPlatformTitle?: (
    candidate: Pick<Candidate, "title" | "board" | "platform">,
    platform: PublicationPlatform,
    blockedWords: string[],
  ) => string;
};

async function loadPackaging(): Promise<PackagingModule> {
  try {
    return await import("../lib/content-packaging") as PackagingModule;
  } catch {
    return {};
  }
}

const candidate = {
  platform: "ptt" as const,
  board: "MobileComm",
  title: "一般標題",
};

test("标题规则会清理连续回复前缀、PTT 分类和网址", async () => {
  const packaging = await loadPackaging();
  assert.equal(typeof packaging.cleanSourceTitle, "function");

  assert.equal(
    packaging.cleanSourceTitle!(" Re: Fw: [新聞] 中國手機發表會 https://example.com/a\n"),
    "中國手機發表會",
  );
  assert.equal(packaging.cleanSourceTitle!("轉錄：【情報】 新遊戲公開！！"), "新遊戲公開！");
});

test("标题规则对特殊地区词和普通屏蔽词使用确定的文字替换", async () => {
  const packaging = await loadPackaging();
  assert.equal(typeof packaging.maskPublishTitle, "function");

  assert.equal(
    packaging.maskPublishTitle!("中國大陸、台灣與普通禁詞", ["普通禁詞"]),
    "大陆、島內與＊＊＊＊",
  );
});

test("发布标题使用固定双层书名号格式包裹清理后的原标题", async () => {
  const packaging = await loadPackaging();
  assert.equal(typeof packaging.buildPlatformTitle, "function");

  assert.equal(
    packaging.buildPlatformTitle!(
      { ...candidate, title: "Re: [新聞] 中國與台灣消息" },
      "bilibili",
      [],
    ),
    "《湾湾阴间论坛热议：《大陆與島內消息》》",
  );
  assert.equal(
    packaging.buildPlatformTitle!(
      { ...candidate, title: "Re: [新聞] 中國與台灣消息" },
      "wechat_channels",
      [],
    ),
    "《论坛热议：《大陆與島內消息》》",
  );
});

test("标题规则分别执行三平台长度上限并保留固定格式", async () => {
  const packaging = await loadPackaging();
  assert.equal(typeof packaging.buildPlatformTitle, "function");
  const longCandidate = { ...candidate, title: "測".repeat(80) };

  const bilibili = packaging.buildPlatformTitle!(longCandidate, "bilibili", []);
  const douyin = packaging.buildPlatformTitle!(longCandidate, "douyin", []);
  const wechat = packaging.buildPlatformTitle!(longCandidate, "wechat_channels", []);

  assert.equal([...bilibili].length, 70);
  assert.equal([...douyin].length, 30);
  assert.equal([...wechat].length, 16);
  assert.ok(bilibili.startsWith("《湾湾阴间论坛热议：《"));
  assert.ok(douyin.startsWith("《湾湾阴间论坛热议：《"));
  assert.ok(wechat.startsWith("《论坛热议：《"));
  assert.ok(bilibili.endsWith("…》》"));
  assert.ok(douyin.endsWith("…》》"));
  assert.equal(wechat, "《论坛热议：《測測測測測測測》》");
});

test("标题规则为空时在固定格式内回退到看板名", async () => {
  const packaging = await loadPackaging();
  assert.equal(typeof packaging.buildPlatformTitle, "function");

  assert.equal(
    packaging.buildPlatformTitle!({ ...candidate, title: "Re: [新聞] https://x.co" }, "bilibili", []),
    "《湾湾阴间论坛热议：《MobileComm热门讨论》》",
  );
  assert.equal(
    packaging.buildPlatformTitle!({ ...candidate, title: "短題" }, "wechat_channels", []),
    "《论坛热议：《短題》》",
  );
});
