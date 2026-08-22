import assert from "node:assert/strict";
import test from "node:test";

import { buildWindowsProxyEnvironment } from "../lib/network/windows-proxy";

test("Windows 系统代理会转换为 Node 可用的 HTTPS 代理环境变量", () => {
  assert.deepEqual(buildWindowsProxyEnvironment({
    enabled: true,
    server: "127.0.0.1:20081",
    bypass: "localhost;127.0.0.1;<local>",
  }), {
    HTTP_PROXY: "http://127.0.0.1:20081",
    HTTPS_PROXY: "http://127.0.0.1:20081",
    NO_PROXY: "localhost,127.0.0.1",
  });
});

test("Windows 分协议代理优先使用 HTTPS 配置且不覆盖手工代理", () => {
  assert.deepEqual(buildWindowsProxyEnvironment({
    enabled: true,
    server: "http=127.0.0.1:20080;https=127.0.0.1:20081",
  }, { HTTPS_PROXY: "http://manual.proxy:8888" }), {
    HTTP_PROXY: "http://127.0.0.1:20080",
  });
});

test("未启用的 Windows 系统代理不会生成 Node 代理变量", () => {
  assert.deepEqual(buildWindowsProxyEnvironment({
    enabled: false,
    server: "127.0.0.1:20081",
  }), {});
});
