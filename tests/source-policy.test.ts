import assert from "node:assert/strict";
import test from "node:test";

import { enabledContentSources, isContentSourceEnabled } from "../lib/pipeline";

test("默认只启用 PTT，X 扫描与处理均被阻断", () => {
  const previous = process.env.ENABLE_X_PIPELINE;
  delete process.env.ENABLE_X_PIPELINE;
  try {
    assert.deepEqual(enabledContentSources(), ["ptt"]);
    assert.equal(isContentSourceEnabled("ptt"), true);
    assert.equal(isContentSourceEnabled("x"), false);
  } finally {
    if (previous === undefined) delete process.env.ENABLE_X_PIPELINE;
    else process.env.ENABLE_X_PIPELINE = previous;
  }
});

test("X 只能通过显式配置重新启用", () => {
  const previous = process.env.ENABLE_X_PIPELINE;
  process.env.ENABLE_X_PIPELINE = "1";
  try {
    assert.deepEqual(enabledContentSources(), ["x", "ptt"]);
  } finally {
    if (previous === undefined) delete process.env.ENABLE_X_PIPELINE;
    else process.env.ENABLE_X_PIPELINE = previous;
  }
});
