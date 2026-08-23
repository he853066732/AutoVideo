import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyAnimalFeedByConfiguredVision,
  classifyLocalEvidenceFrames,
} from "../lib/animal-video/local-vision";

const frames = [
  { path: "/generated/animal/feed-evidence/local-0.jpg", seconds: 0.8 },
  { path: "/generated/animal/feed-evidence/local-1.jpg", seconds: 1.7 },
  { path: "/generated/animal/feed-evidence/local-2.jpg", seconds: 2.6 },
];

test("本地视觉模型会向回环地址发送三帧并解析统一分类结果", async () => {
  const classification = await classifyLocalEvidenceFrames({ title: "小猫玩耍", frames }, {
    baseUrl: "http://127.0.0.1:1234/v1",
    model: "Qwen2.5-VL-3B-Instruct-GGUF",
    readFile: () => Buffer.from("image-bytes"),
    fetch: async (url, request) => {
      assert.equal(String(url), "http://127.0.0.1:1234/v1/chat/completions");
      const body = JSON.parse(String(request?.body)) as { messages: Array<{ content: unknown[] }>; max_tokens: number };
      assert.equal(body.messages[0]?.content.filter((part) => (part as { type: string }).type === "image_url").length, 3);
      assert.equal(body.max_tokens, 192);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        usable: true,
        majorCategory: "animal",
        minorCategory: "cat",
        tags: ["playful"],
        riskTags: [],
        confidence: 0.87,
        reason: "A cat is playing.",
      }) } }] }));
    },
  });

  assert.deepEqual(classification.labels, ["大类:动物", "小类:猫", "玩耍"]);
});

test("本地视觉模型返回 Markdown 代码块时仍解析其中的 JSON", async () => {
  const classification = await classifyLocalEvidenceFrames({ title: "小猫玩耍", frames }, {
    readFile: () => Buffer.from("image-bytes"),
    fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: "```json\n{\"usable\":true,\"majorCategory\":\"animal\",\"minorCategory\":\"cat\",\"tags\":[],\"riskTags\":[],\"confidence\":0.88,\"reason\":\"cat\"}\n```" } }] })),
  });

  assert.equal(classification.majorCategory, "animal");
  assert.equal(classification.confidence, 0.88);
});

test("本地视觉模型把单个分类对象包成数组时仍解析分类", async () => {
  const classification = await classifyLocalEvidenceFrames({ title: "小猫玩耍", frames }, {
    readFile: () => Buffer.from("image-bytes"),
    fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: "[{\"usable\":true,\"majorCategory\":\"animal\",\"minorCategory\":\"cat\",\"tags\":[],\"riskTags\":[],\"confidence\":0.86,\"reason\":\"cat\"}]" } }] })),
  });

  assert.equal(classification.majorCategory, "animal");
  assert.equal(classification.confidence, 0.86);
});

test("配置为 local 时推荐流使用本地分类器的结果", async () => {
  const result = await classifyAnimalFeedByConfiguredVision({
    items: [{
      sourceUrl: "https://www.tiktok.com/@catlab/video/741234567891",
      title: "本地小猫", creatorName: "@catlab", discoveryMethod: "feed", evidenceFrames: frames,
    }],
  }, {
    provider: "local",
    localFilter: async (input) => ({ ...input, items: input.items.map((item) => ({
      ...item, discoveryScore: 88, visualLabels: ["本地模型"],
    })) }),
  });

  assert.deepEqual(result.items[0]?.visualLabels, ["本地模型"]);
});
