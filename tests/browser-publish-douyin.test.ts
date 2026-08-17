import assert from "node:assert/strict";
import test from "node:test";

import { chromium, type Page } from "playwright-core";

import { resolveBrowserExecutable } from "../lib/browser-publish/browser-session";
import { saveConfiguredDraft } from "../lib/browser-publish/adapters/shared";
import { PublishUncertainError } from "../lib/browser-publish/errors";

test("抖音必须等视频上传与检测都完成后才进入提交阶段", async (t) => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    waitForDouyinVideoReady?: (page: Page, timeoutMs: number) => Promise<void>;
  };
  assert.equal(typeof shared.waitForDouyinVideoReady, "function");

  const browser = await chromium.launch({
    executablePath: resolveBrowserExecutable(),
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`
    <main id="upload"><input type="file" accept="video/mp4"></main>
    <button>发布</button>
  `);
  await page.evaluate(() => {
    const upload = document.querySelector("#upload");
    setTimeout(() => {
      if (upload) upload.innerHTML = '<div class="upload-progress">上传过程中请不要删除/移动文件 10%</div>';
    }, 100);
    setTimeout(() => {
      if (upload) upload.innerHTML = '<video></video><div>预览视频</div><div>重新上传</div><div class="progressing">检测中19%</div>';
    }, 250);
    setTimeout(() => document.querySelector(".progressing")?.remove(), 500);
  });

  const startedAt = Date.now();
  await shared.waitForDouyinVideoReady!(page, 3_000);

  assert.ok(Date.now() - startedAt >= 700, "视频检测尚未稳定完成时不应继续");
});

test("抖音跳到内容管理页但找不到本次标题时不能判定发布成功", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    finalizePortalSubmission: (
      page: Page,
      platform: "douyin",
      options: {
        successTimeoutMs: number;
        verificationTimeoutMs: number;
        saveDraftOnVerification: boolean;
        expectedTitle: string;
      },
    ) => Promise<{ status: string }>;
  };
  const locator = {
    first: () => locator,
    waitFor: async () => {
      throw new Error("not visible");
    },
    innerText: async () => "没有更多作品",
  };
  const page = {
    url: () => "https://creator.douyin.com/creator-micro/content/manage?enter_from=publish",
    locator: () => locator,
    waitForTimeout: async () => new Promise((resolve) => setTimeout(resolve, 20)),
  } as unknown as Page;

  await assert.rejects(
    shared.finalizePortalSubmission(page, "douyin", {
      successTimeoutMs: 10,
      verificationTimeoutMs: 0,
      saveDraftOnVerification: false,
      expectedTitle: "《湾湾阴间论坛热议：《测试标题》》",
    }),
    (error: Error) => error instanceof PublishUncertainError,
  );
});

test("抖音短信验证后的临时内容会恢复编辑并点击暂存离开", async () => {
  const actions: string[] = [];
  let state: "verification" | "banner" | "editor" | "saved" = "verification";
  const draftButtons = new Set([
    "button:has-text('暂存离开')",
    "button:has-text('保存草稿')",
    "button:has-text('存草稿')",
  ]);
  const locatorFor = (selector: string) => {
    const activate = () => {
      if (selector === "button:text-is('取消')") {
        actions.push("cancel-verification");
        state = "banner";
      } else if (selector === "text=继续编辑") {
        actions.push("resume");
        state = "editor";
      } else if (draftButtons.has(selector)) {
        actions.push("save-draft");
        state = "saved";
      }
    };
    const locator = {
      first: () => locator,
      waitFor: async () => {
        if (selector === "button:text-is('取消')" && state === "verification") return;
        if (selector === "text=你还有上次未发布的视频" && state === "banner") return;
        if (selector === "text=继续编辑" && state === "banner") return;
        if (draftButtons.has(selector) && state === "editor") return;
        if (selector === "text=你还有上次未发布的视频" && state === "saved") return;
        throw new Error("not visible");
      },
      click: async () => {
        activate();
      },
      evaluate: async () => activate(),
    };
    return locator;
  };
  const page = {
    url: () => state === "editor"
      ? "https://creator.douyin.com/creator-micro/content/post/video?enter_from=draft"
      : "https://creator.douyin.com/creator-micro/content/upload?enter_from=publish",
    locator: locatorFor,
    evaluate: async () => ({ started: state === "editor", ready: state === "editor" }),
    waitForTimeout: async (timeoutMs: number) => new Promise(
      (resolve) => setTimeout(resolve, Math.min(timeoutMs, 100)),
    ),
  } as unknown as Page;

  await saveConfiguredDraft(page, "douyin");

  assert.deepEqual(actions, ["cancel-verification", "resume", "save-draft"]);
});
