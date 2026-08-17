import assert from "node:assert/strict";
import test from "node:test";

import { requireClickable } from "../lib/browser-publish/dom";
import { chromium, type Page } from "playwright-core";

import { resolveBrowserExecutable } from "../lib/browser-publish/browser-session";
import { platformPublishConfig } from "../lib/browser-publish/platform-config";

test("最终提交前先执行 trial click，确认按钮可操作但不提前点击", async () => {
  const actions: string[] = [];
  const locator = {
    first: () => locator,
    waitFor: async () => undefined,
    evaluate: async () => false,
    click: async (options?: { trial?: boolean }) => {
      actions.push(options?.trial ? "trial" : "click");
    },
  };
  const page = { locator: () => locator } as unknown as Page;

  const result = await requireClickable(page, ["button"], "发布按钮", 1_000, 0);

  assert.equal(result, locator);
  assert.deepEqual(actions, ["trial"]);
});

test("抖音只定位文字完全匹配的最终发布按钮", async (t) => {
  const browser = await chromium.launch({
    executablePath: resolveBrowserExecutable(),
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(`
    <button>作品发布</button>
    <button data-final-submit>发布</button>
  `);

  const button = await requireClickable(
    page,
    platformPublishConfig.douyin.submitButtons,
    "最终发布按钮",
    1_000,
    0,
  );

  assert.equal(await button.getAttribute("data-final-submit"), "");
});

test("最终发布按钮必须连续稳定可用后才返回", async (t) => {
  const browser = await chromium.launch({
    executablePath: resolveBrowserExecutable(),
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<button data-final-submit>发布</button>');
  await page.evaluate(() => {
    const button = document.querySelector("button");
    setTimeout(() => button?.setAttribute("disabled", ""), 100);
    setTimeout(() => button?.removeAttribute("disabled"), 350);
  });

  const startedAt = Date.now();
  const button = await requireClickable(page, ["button"], "最终发布按钮", 2_000, 500);

  assert.ok(Date.now() - startedAt >= 700, "不应在按钮短暂可用时提前返回");
  assert.equal(await button.isEnabled(), true);
});
