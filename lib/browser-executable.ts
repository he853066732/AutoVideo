import { existsSync } from "node:fs";
import path from "node:path";

const windowsBrowserCandidates = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

export function resolveBrowserExecutable(options: { requireExists?: boolean } = {}) {
  const requireExists = options.requireExists ?? true;
  const configured = process.env.BROWSER_PATH;
  if (configured) {
    const resolved = path.resolve(configured);
    if (!requireExists || existsSync(resolved)) return resolved;
    throw new Error(`BROWSER_PATH 指向的浏览器不存在：${resolved}`);
  }
  const executable = windowsBrowserCandidates.find((candidate) => existsSync(candidate));
  if (executable) return executable;
  if (!requireExists) return windowsBrowserCandidates[0];
  throw new Error("没有找到 Chrome 或 Edge，请通过 BROWSER_PATH 配置浏览器路径");
}
