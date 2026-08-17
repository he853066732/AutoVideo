import assert from "node:assert/strict";
import test from "node:test";

import { chromium, type Page } from "playwright-core";

import { resolveBrowserExecutable } from "../lib/browser-publish/browser-session";
import { fillFirst, requireClickable } from "../lib/browser-publish/dom";
import { platformPublishConfig } from "../lib/browser-publish/platform-config";
import { waitForRiskControlResolution } from "../lib/browser-publish/adapters/shared";

function wechatEntryPage() {
  let currentUrl = "about:blank";
  let view: "blank" | "video-list" | "composer" = "blank";

  const page = {
    async goto(url: string) {
      currentUrl = url;
      view = url.endsWith("/platform/post/list") ? "video-list" : "blank";
    },
    url: () => currentUrl,
    waitForTimeout: async () => undefined,
    locator(selector: string) {
      const isPublishEntry = selector.includes("发表视频");
      const isUploadInput = selector.includes("input[type='file']");
      const locator = {
        first: () => locator,
        count: async () => isUploadInput && view === "composer" ? 1 : 0,
        waitFor: async () => {
          if (!isPublishEntry || view !== "video-list") throw new Error("not visible");
        },
        click: async () => {
          if (!isPublishEntry || view !== "video-list") throw new Error("not clickable");
          view = "composer";
          currentUrl = "https://channels.weixin.qq.com/platform/post/create";
        },
      };
      return locator;
    },
  } as unknown as Page;

  return page;
}

test("视频号从视频列表进入发表页后才开始查找上传控件", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    openWechatVideoComposer?: (page: Page, timeoutMs: number) => Promise<void>;
  };
  assert.equal(typeof shared.openWechatVideoComposer, "function");

  const page = wechatEntryPage();
  await shared.openWechatVideoComposer!(page, 100);

  assert.equal(page.url(), "https://channels.weixin.qq.com/platform/post/create");
});

test("视频号描述框的空 contenteditable 属性可以正常填写", async (t) => {
  const browser = await chromium.launch({
    executablePath: resolveBrowserExecutable(),
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<div contenteditable="" data-placeholder="添加描述" class="input-editor"></div>');

  await fillFirst(
    page,
    platformPublishConfig.wechat_channels.descriptionInputs,
    "测试描述",
    "作品描述输入框",
  );

  assert.equal(await page.locator(".input-editor").textContent(), "测试描述");
});

test("视频号实名扫码提示会被识别为发布验证", async (t) => {
  const browser = await chromium.launch({
    executablePath: resolveBrowserExecutable(),
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent("<div>使用手机微信扫码，开始实名信息核验</div>");

  await assert.rejects(
    waitForRiskControlResolution(page, "wechat_channels", 0, "提交时"),
    (error: Error) => error.name === "ActionRequiredError" && /安全验证/.test(error.message),
  );
});

test("视频号点击发表后出现扫码验证时改存草稿", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    finalizePortalSubmission?: (
      page: Page,
      platform: "wechat_channels",
      options: {
        successTimeoutMs: number;
        verificationTimeoutMs: number;
        saveDraftOnVerification: boolean;
      },
    ) => Promise<{ status: string }>;
  };
  assert.equal(typeof shared.finalizePortalSubmission, "function");

  const config = platformPublishConfig.wechat_channels;
  const riskSignals = new Set(config.riskControlSignals);
  const draftButtons = new Set(config.draftButtons);
  let currentUrl = config.publishUrl;
  let draftSaved = false;
  const page = {
    url: () => currentUrl,
    waitForTimeout: async () => undefined,
    locator(selector: string) {
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (draftButtons.has(selector)) return;
          if (riskSignals.has(selector) && !draftSaved) return;
          throw new Error("not visible");
        },
        click: async () => {
          if (!draftButtons.has(selector)) throw new Error("not clickable");
          draftSaved = true;
          currentUrl = "https://channels.weixin.qq.com/platform/post/list";
        },
        evaluate: async () => undefined,
      };
      return locator;
    },
  } as unknown as Page;

  const result = await shared.finalizePortalSubmission!(page, "wechat_channels", {
    successTimeoutMs: 100,
    verificationTimeoutMs: 0,
    saveDraftOnVerification: true,
  });

  assert.equal(result.status, "drafted");
  assert.equal(draftSaved, true);
});

test("视频号发表按钮带 disabled 类时会等待平台处理完成", async (t) => {
  const browser = await chromium.launch({
    executablePath: resolveBrowserExecutable(),
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(
    '<button class="weui-desktop-btn weui-desktop-btn_disabled">发表</button>',
  );
  await page.evaluate(() => {
    setTimeout(() => {
      document.querySelector("button")?.classList.remove("weui-desktop-btn_disabled");
    }, 150);
  });

  const button = await requireClickable(page, ["button:has-text('发表')"], "最终发布按钮", 2_000);

  assert.doesNotMatch(await button.getAttribute("class") ?? "", /disabled/i);
});

test("视频号填写简介时不再附加话题标签", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    fillDescription?: (
      page: Page,
      platform: "wechat_channels",
      context: {
        payload: { description: string; tags: string[] };
      },
    ) => Promise<void>;
  };
  assert.equal(typeof shared.fillDescription, "function");
  const values: string[] = [];
  const descriptionSelectors = new Set(platformPublishConfig.wechat_channels.descriptionInputs);
  const page = {
    locator(selector: string) {
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!descriptionSelectors.has(selector)) throw new Error("not visible");
        },
        fill: async (value: string) => values.push(value),
      };
      return locator;
    },
  } as unknown as Page;

  await shared.fillDescription!(page, "wechat_channels", {
    payload: { description: "正常简介", tags: ["热门", "资讯", "PTT"] },
  });

  assert.deepEqual(values, ["正常简介"]);
});
