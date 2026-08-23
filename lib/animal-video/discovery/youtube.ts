import type { AnimalDiscoverySource } from "../types";
import type { DiscoveryResult } from "./types";

interface YouTubeSearchResponse {
  nextPageToken?: string;
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      channelId?: string;
      publishedAt?: string;
      thumbnails?: { medium?: { url?: string }; high?: { url?: string }; default?: { url?: string } };
    };
  }>;
}

export interface YouTubeDiscoveryDependencies {
  apiKey?: string;
  cursor?: string;
  fetch?: typeof globalThis.fetch;
}

export async function discoverYouTubeVideos(
  source: AnimalDiscoverySource,
  dependencies: YouTubeDiscoveryDependencies = {},
): Promise<DiscoveryResult> {
  const apiKey = dependencies.apiKey?.trim() || process.env.YOUTUBE_DATA_API_KEY?.trim();
  if (!apiKey) throw new Error("缺少 YOUTUBE_DATA_API_KEY，无法搜索 YouTube 候选");
  const fetcher = dependencies.fetch ?? globalThis.fetch;
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("safeSearch", "strict");
  url.searchParams.set("maxResults", String(Math.min(50, source.maxResults * 3)));
  url.searchParams.set("key", apiKey);
  if (source.kind === "creator") url.searchParams.set("channelId", source.queryOrUrl);
  else url.searchParams.set("q", source.queryOrUrl);
  if (dependencies.cursor || source.lastCursor) url.searchParams.set("pageToken", dependencies.cursor ?? source.lastCursor!);
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`YouTube 搜索失败：${response.status}`);
  const payload = await response.json() as YouTubeSearchResponse;
  return {
    nextCursor: payload.nextPageToken,
    items: (payload.items ?? []).flatMap((item) => {
      const videoId = item.id?.videoId;
      const snippet = item.snippet;
      if (!videoId || !snippet?.title || !snippet.channelTitle) return [];
      return [{
        sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
        title: snippet.title,
        creatorName: snippet.channelTitle,
        creatorHandle: snippet.channelId,
        thumbnailUrl: snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url,
        publishedAt: snippet.publishedAt,
        discoveryMethod: "youtube_api" as const,
      }];
    }),
  };
}
