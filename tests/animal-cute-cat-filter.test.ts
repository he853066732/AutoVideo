import assert from "node:assert/strict";
import test from "node:test";

import {
  filterCuteCatDiscoveryResult,
} from "../lib/animal-video/discovery/cute-cat-filter";

test("视觉筛选前保留 TikTok 的原始标题和候选顺序", () => {
  const result = filterCuteCatDiscoveryResult({
    items: [
      {
        sourceUrl: "https://www.tiktok.com/@cats/video/741234567890",
        title: "Real rescue kitten learns to play",
        creatorName: "Cat Home",
        discoveryMethod: "browser",
      },
      {
        sourceUrl: "https://www.tiktok.com/@cartoons/video/741234567891",
        title: "Cute cat animation for kids",
        creatorName: "Cartoon World",
        discoveryMethod: "browser",
      },
      {
        sourceUrl: "https://www.tiktok.com/@art/video/741234567892",
        title: "治愈系猫咪插画动画",
        creatorName: "画画猫",
        discoveryMethod: "browser",
      },
    ],
  });

  assert.deepEqual(result.items.map((item) => item.title), [
    "Real rescue kitten learns to play",
    "Cute cat animation for kids",
    "治愈系猫咪插画动画",
  ]);
});

test("TikTok 的排序标签或热度数字交由视觉筛选处理", () => {
  const result = filterCuteCatDiscoveryResult({
    items: [
      {
        sourceUrl: "https://www.tiktok.com/@caridescent/video/7673896698531384607",
        title: "获赞最多",
        creatorName: "@caridescent",
        discoveryMethod: "browser",
      },
      {
        sourceUrl: "https://www.tiktok.com/@equmiart/video/7660453549817482518",
        title: "3.3M",
        creatorName: "@equmiart",
        discoveryMethod: "browser",
      },
      {
        sourceUrl: "https://www.tiktok.com/@realcats/video/741234567890",
        title: "Real kitten playing in a cardboard box",
        creatorName: "Real Cat Home",
        discoveryMethod: "browser",
      },
    ],
  });

  assert.deepEqual(result.items.map((item) => item.title), [
    "获赞最多",
    "3.3M",
    "Real kitten playing in a cardboard box",
  ]);
});

test("文本中的真实猫线索不会改变搜索结果排序", () => {
  const result = filterCuteCatDiscoveryResult({
    items: [
      {
        sourceUrl: "https://www.tiktok.com/@cats/video/741234567890",
        title: "Cat video",
        creatorName: "Cat Home",
        discoveryMethod: "browser",
      },
      {
        sourceUrl: "https://www.tiktok.com/@cats/video/741234567891",
        title: "Adorable real rescue kitten plays with a toy",
        creatorName: "Real Pet Cats",
        discoveryMethod: "browser",
      },
    ],
  });

  assert.equal(result.items.length, 2);
  assert.equal(result.items[0]?.title, "Cat video");
  assert.equal(result.items[1]?.title, "Adorable real rescue kitten plays with a toy");
});
