import assert from "node:assert/strict";
import test from "node:test";

import { platformPublishConfig } from "../lib/browser-publish/platform-config";

test("三平台均使用官方创作者后台，并配置登录与提交成功判定", () => {
  assert.match(platformPublishConfig.bilibili.publishUrl, /^https:\/\/member\.bilibili\.com\//);
  assert.match(platformPublishConfig.douyin.publishUrl, /^https:\/\/creator\.douyin\.com\//);
  assert.match(platformPublishConfig.wechat_channels.publishUrl, /^https:\/\/channels\.weixin\.qq\.com\//);

  for (const config of Object.values(platformPublishConfig)) {
    assert.ok(config.loginSignals.length > 0);
    assert.ok(config.successSignals.length > 0);
    assert.ok(config.successUrlPatterns.length > 0);
    assert.ok(config.submitButtons.length > 0);
    assert.ok(Array.isArray(config.uploadTriggers) && config.uploadTriggers.length > 0);
    assert.ok(Array.isArray(config.preUploadDismissButtons));
    assert.ok(Array.isArray(config.coverInputs) && config.coverInputs.length > 0);
    assert.ok(Array.isArray(config.coverTriggers) && config.coverTriggers.length > 0);
  }
});

test("B站适配器明确选择自制，另外两个平台不冒充原创", () => {
  assert.deepEqual(platformPublishConfig.bilibili.declarationLabels, ["自制"]);
  assert.deepEqual(platformPublishConfig.douyin.declarationLabels, []);
  assert.deepEqual(platformPublishConfig.wechat_channels.declarationLabels, []);
});

test("B站配置上传前首次使用引导的关闭按钮", () => {
  assert.ok(platformPublishConfig.bilibili.preUploadDismissButtons.some(
    (selector) => selector.includes("知道了"),
  ));
});

test("B站封面选择器覆盖新版添加封面入口", () => {
  assert.ok(platformPublishConfig.bilibili.coverTriggers.some(
    (selector) => selector.includes("添加封面"),
  ));
});

test("B站风险识别覆盖封面裁切后的连线验证", () => {
  assert.ok(platformPublishConfig.bilibili.riskControlSignals.some(
    (selector) => selector.includes("请移动棋子"),
  ));
});

test("抖音封面配置覆盖新版保存按钮", () => {
  assert.ok(platformPublishConfig.douyin.coverConfirmButtons.some(
    (selector) => selector.includes("保存"),
  ));
});

test("抖音配置覆盖新版封面卡片和作品简介字段", () => {
  assert.ok(platformPublishConfig.douyin.coverTriggers.includes("text=选择封面"));
  assert.ok(platformPublishConfig.douyin.descriptionInputs.some(
    (selector) => selector.includes("作品简介"),
  ));
});
