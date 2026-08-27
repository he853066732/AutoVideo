import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

import { resolveBrowserExecutable } from "../../browser-executable";

export function discoveryProfilePath() {
  return path.join(process.cwd(), "data", "discovery-browser-profiles", "tiktok");
}

export function openTikTokLoginBrowser() {
  const profileDir = discoveryProfilePath();
  mkdirSync(profileDir, { recursive: true });
  const child = spawn(resolveBrowserExecutable(), [
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--disable-notifications",
    "https://www.tiktok.com/foryou",
  ], { detached: true, stdio: "ignore", windowsHide: false });
  child.unref();
  return { profileDir, processId: child.pid };
}
