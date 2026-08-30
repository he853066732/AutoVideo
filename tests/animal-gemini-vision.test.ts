import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyAnimalFeedByGemini,
  classifyGeminiEvidenceFrames,
  isRealCatClassification,
} from "../lib/animal-video/gemini-vision";

test("Gemini 请求失败会解释地区限制并隐藏密钥", async () => {
  const key = "test/key+secret";
  for (const [body, expected] of [
    [JSON.stringify({ error: { message: "User location is not supported for the API use." } }), /当前所在地不在 Gemini API 支持地区内/],
    [JSON.stringify({ error: { message: `Invalid key ${key} ${encodeURIComponent(key)}` } }), /Invalid key \[REDACTED\] \[REDACTED\]/],
    ["<html>Bad gateway</html>", /Gemini 图像分类请求失败：400$/],
  ] as const) {
    await assert.rejects(classifyGeminiEvidenceFrames({
      title: "test", frames: [{ path: "/generated/animal/feed-evidence/a.jpg", seconds: 0 }],
    }, {
      apiKey: key,
      readFile: () => Buffer.from("image"),
      fetch: async () => new Response(body, { status: 400 }),
    }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, expected);
      assert.ok(!error.message.includes(key));
      assert.ok(!error.message.includes(encodeURIComponent(key)));
      return true;
    });
  }
});

test("下载发布过滤器只接受动物萌宠中的真人实拍猫", () => {
  const base = { usable: true, majorCategory: "animal_pet", minorCategory: "猫", tags: ["宠物"], sceneTags: ["室内"], formatTags: ["真人实拍"], riskTags: [], confidence: 0.95, reason: "真实猫", labels: [] };
  assert.equal(isRealCatClassification(base), true);
  assert.equal(isRealCatClassification({ ...base, formatTags: ["动画"] }), false);
  assert.equal(isRealCatClassification({ ...base, formatTags: ["真人实拍", "影视片段"] }), false);
  assert.equal(isRealCatClassification({ ...base, majorCategory: "games_animation" }), false);
  assert.equal(isRealCatClassification({ ...base, minorCategory: "狗" }), false);
});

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
          chineseTitle: "小猫和主人一起玩耍",
          chineseDescription: "一只小猫在室内开心地和主人互动。",
          majorCategory: "animal",
          minorCategory: "cat",
          tags: ["playful", "indoor"],
          sceneTags: ["室内"],
          formatTags: ["真人实拍"],
          riskTags: [],
          confidence: 0.91,
          reason: "A real cat is playing indoors.",
        }) }] } }],
      }));
    },
  });

  assert.deepEqual(classification.labels, ["大类:动物萌宠", "小类:猫", "室内", "玩耍", "场景:室内", "形式:真人实拍"]);
  assert.equal(classification.chineseTitle, "小猫和主人一起玩耍");
  assert.equal(classification.chineseDescription, "一只小猫在室内开心地和主人互动。");
  assert.equal(classification.confidence, 0.91);
});

test("Gemini 分类要求 usable 为 true 且无风险标签才保留", async () => {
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
      usable: false, majorCategory: "people_life", minorCategory: "儿童游泳", tags: ["泳池"], sceneTags: ["室内"], formatTags: ["真人实拍"], riskTags: [],
      confidence: 0.9, labels: ["大类:人物", "小类:children", "pool"], reason: "Children swimming.",
    }) : ({
      usable: false, majorCategory: "other", minorCategory: "时事报道", tags: ["新闻"], sceneTags: [], formatTags: ["新闻画面"], riskTags: ["politics"],
      confidence: 0.98, labels: ["大类:新闻政治", "风险:政治"], reason: "Political news footage.",
    }),
  });

  assert.equal(result.items.length, 0);
});
