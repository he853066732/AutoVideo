import assert from "node:assert/strict";
import test from "node:test";

test("综合主题在工作台显示为综合热点", async () => {
  let topicModule: { topicDisplayName?: (topic: "tech" | "gaming" | "general") => string } = {};
  try {
    topicModule = await import("../lib/topic");
  } catch {
    // The assertion below records the missing user-visible behavior.
  }
  assert.equal(typeof topicModule.topicDisplayName, "function", "应提供统一的主题显示名称");
  assert.equal(topicModule.topicDisplayName!("general"), "综合热点");
  assert.equal(topicModule.topicDisplayName!("tech"), "科技热点");
  assert.equal(topicModule.topicDisplayName!("gaming"), "游戏热点");
});
