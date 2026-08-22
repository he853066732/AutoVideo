import type { AnimalDiscoverySource } from "../types";
import type { DiscoveryResult } from "./types";
import { discoverBrowserVideos } from "./browser";
import { discoverYouTubeVideos } from "./youtube";

export * from "./types";
export * from "./browser";
export * from "./youtube";

export function discoverAnimalVideos(source: AnimalDiscoverySource): Promise<DiscoveryResult> {
  return source.platform === "youtube" ? discoverYouTubeVideos(source) : discoverBrowserVideos(source);
}
