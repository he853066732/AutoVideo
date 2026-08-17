import type { Platform } from "./types";

export function enabledContentSources(): Platform[] {
  return process.env.ENABLE_X_PIPELINE === "1" ? ["x", "ptt"] : ["ptt"];
}

export function isContentSourceEnabled(platform: Platform) {
  return platform === "ptt" || process.env.ENABLE_X_PIPELINE === "1";
}
