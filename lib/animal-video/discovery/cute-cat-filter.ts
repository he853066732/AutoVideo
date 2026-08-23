import type { DiscoveryResult } from "./types";

// TikTok 搜索页经常只提供排序标签，不能用标题或简介判断素材类型。
// 真实猫与动画猫的判定统一交由本地视觉模型完成。
export function filterCuteCatDiscoveryResult(result: DiscoveryResult, maxResults = result.items.length): DiscoveryResult {
  return {
    ...result,
    items: result.items.slice(0, maxResults),
  };
}
