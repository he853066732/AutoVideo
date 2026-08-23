import type { AnimalDiscoverySource } from "../types";
import type { DiscoveryResult } from "./types";
import { discoverBrowserVideos } from "./browser";
import { readAuthorizedTikTokFeed } from "./tiktok-feed";
import { discoverYouTubeVideos } from "./youtube";

export * from "./types";
export * from "./browser";
export * from "./youtube";
export * from "./tiktok-feed";

export async function discoverAnimalVideos(source: AnimalDiscoverySource): Promise<DiscoveryResult> {
  if (source.platform === "tiktok" && source.kind === "recommendation") {
    const feed = await readAuthorizedTikTokFeed({
      maxVideos: source.maxResults,
      minimumPopularity: source.minimumPopularity,
    });
    return {
      items: feed.items.map((item) => ({
        sourceUrl: item.sourceUrl,
        title: item.title,
        creatorName: item.creatorName,
        creatorHandle: item.creatorHandle,
        thumbnailUrl: item.evidenceFrames[0]?.path,
        discoveryMethod: "feed" as const,
        popularity: item.popularity,
        evidenceFrames: item.evidenceFrames,
      })),
    };
  }
  return source.platform === "youtube" ? discoverYouTubeVideos(source) : discoverBrowserVideos(source);
}
