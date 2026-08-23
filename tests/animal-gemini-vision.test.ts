import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyAnimalFeedByGemini,
  classifyGeminiEvidenceFrames,
} from "../lib/animal-video/gemini-vision";

test("Gemini 三帧分类会生成稳定的本地分类标签", async () => {
  const classification = await classifyGeminiEvidenceFrames({
    title: "小猫和主人玩耍",
    frames: [
      { path: "/generated/animal/feed-evidence/a-0.jpg", seconds: 0.8 },
      { path: "/generated/animal/feed-evidence/a-1.jpg", seconds: 1.7 },
      { path: "/generated/animal/feed-evidence/a-2.jpg", seconds: 2.6 },
    ],
  }, {
    apiKey: "test-key",
    readFile: () => Buffer.from("image-bytes"),
    fetch: async (_url, request) => {
      const body = JSON.parse(String(request?.body)) as { contents: Array<{ parts: unknown[] }> };
      assert.equal(body.contents[0]?.parts.filter((part) => "inline_data" in (part as object)).length, 3);
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          usable: true,
          majorCategory: "animal",
          minorCategory: "cat",
          tags: ["playful", "indoor"],
          riskTags: [],
          confidence: 0.91,
          reason: "A real cat is playing indoors.",
        }) }] } }],
      }));
    },
  });

  assert.deepEqual(classification.labels, ["大类:动物", "小类:猫", "室内", "玩耍"]);
  assert.equal(classification.confidence, 0.91);
});

test("Gemini 分类会保留安全的人物视频并拒绝政治相关视频", async () => {
  const result = await classifyAnimalFeedByGemini({
    items: [
      {
        sourceUrl: "https://www.tiktok.com/@creator/video/741234567891",
        title: "儿童游泳", creatorName: "@creator", discoveryMethod: "feed",
        evidenceFrames: [
          { path: "/generated/animal/feed-evidence/person-0.jpg", seconds: 0.8 },
          { path: "/generated/animal/feed-evidence/person-1.jpg", seconds: 1.7 },
          { path: "/generated/animal/feed-evidence/person-2.jpg", seconds: 2.6 },
        ],
      },
      {
        sourceUrl: "https://www.tiktok.com/@catlab/video/741234567890",
        title: "时事报道",
        creatorName: "@catlab",
        discoveryMethod: "feed",
        evidenceFrames: [
          { path: "/generated/animal/feed-evidence/b-0.jpg", seconds: 0.8 },
          { path: "/generated/animal/feed-evidence/b-1.jpg", seconds: 1.7 },
          { path: "/generated/animal/feed-evidence/b-2.jpg", seconds: 2.6 },
        ],
      },
    ],
  }, {
    classify: async (item) => item.title === "儿童游泳" ? ({
      usable: false, majorCategory: "person", minorCategory: "children", tags: ["pool"], riskTags: [],
      confidence: 0.9, labels: ["大类:人物", "小类:children", "pool"], reason: "Children swimming.",
    }) : ({
      usable: false, majorCategory: "news_politics", minorCategory: "politics", tags: ["news"], riskTags: ["politics"],
      confidence: 0.98, labels: ["大类:新闻政治", "风险:政治"], reason: "Political news footage.",
    }),
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]?.visualLabels?.[0], "大类:人物");
});
