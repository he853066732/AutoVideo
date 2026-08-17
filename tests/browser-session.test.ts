import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import {
  publisherBrowserArguments,
  publisherProfilePath,
  resolveBrowserExecutable,
} from "../lib/browser-publish/browser-session";

test("三个平台使用相互隔离的持久登录目录", () => {
  const profiles = ["bilibili", "douyin", "wechat_channels"].map((platform) =>
    publisherProfilePath(platform as "bilibili" | "douyin" | "wechat_channels"),
  );
  assert.equal(new Set(profiles).size, 3);
  assert.ok(profiles.every((profile) => profile.includes(path.join("data", "browser-profiles"))));
  assert.ok(profiles.every((profile) => !profile.includes(path.join("Google", "Chrome", "User Data"))));
});

test("可以通过环境变量固定发布专用浏览器", () => {
  const previous = process.env.PUBLISH_BROWSER_PATH;
  process.env.PUBLISH_BROWSER_PATH = "C:\\publisher-browser\\chrome.exe";
  try {
    assert.equal(resolveBrowserExecutable({ requireExists: false }), process.env.PUBLISH_BROWSER_PATH);
  } finally {
    if (previous === undefined) delete process.env.PUBLISH_BROWSER_PATH;
    else process.env.PUBLISH_BROWSER_PATH = previous;
  }
});

test("发布浏览器不使用隐藏自动化特征的规避参数", () => {
  assert.ok(!publisherBrowserArguments().some((argument) => argument.includes("AutomationControlled")));
});

test("发布专用浏览器关闭通知权限弹窗避免遮挡投稿页面", () => {
  assert.ok(publisherBrowserArguments().includes("--disable-notifications"));
});
