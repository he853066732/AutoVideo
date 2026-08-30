import assert from "node:assert/strict";
import test from "node:test";
import { classifyDashScopeEvidenceFrames, classifyAnimalFeedByDashScope } from "../lib/animal-video/dashscope-vision";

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
      assert.equal(body.max_tokens, 384);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        usable: true,
        majorCategory: "animal",
        minorCategory: "cat",
        tags: ["playful"],
        sceneTags: ["室内"],
        formatTags: ["真人实拍"],
        riskTags: [],
        confidence: 0.87,
        reason: "A cat is playing.",
      }) } }] }));
    },
  });

  assert.deepEqual(classification.labels, ["大类:动物萌宠", "小类:猫", "玩耍", "场景:室内", "形式:真人实拍"]);
});

test("本地视觉模型返回 Markdown 代码块时仍解析其中的 JSON", async () => {
  const classification = await classifyLocalEvidenceFrames({ title: "小猫玩耍", frames }, {
    readFile: () => Buffer.from("image-bytes"),
    fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: "```json\n{\"usable\":true,\"majorCategory\":\"animal\",\"minorCategory\":\"cat\",\"tags\":[],\"riskTags\":[],\"confidence\":0.88,\"reason\":\"cat\"}\n```" } }] })),
  });

  assert.equal(classification.majorCategory, "animal_pet");
  assert.equal(classification.confidence, 0.88);
});

test("本地视觉模型把单个分类对象包成数组时仍解析分类", async () => {
  const classification = await classifyLocalEvidenceFrames({ title: "小猫玩耍", frames }, {
    readFile: () => Buffer.from("image-bytes"),
    fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: "[{\"usable\":true,\"majorCategory\":\"animal\",\"minorCategory\":\"cat\",\"tags\":[],\"riskTags\":[],\"confidence\":0.86,\"reason\":\"cat\"}]" } }] })),
  });

  assert.equal(classification.majorCategory, "animal_pet");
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

test("百炼发送三帧到官方接口并以非思考 JSON 模式分类", async () => {
  const classification = await classifyDashScopeEvidenceFrames({ title: "小猫", frames }, {
    apiKey: "test-key", model: "qwen3-vl-plus",
    readFile: () => Buffer.from("image-bytes"),
    fetch: async (url, request) => {
      assert.equal(String(url), "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions");
      assert.equal(new Headers(request?.headers).get("authorization"), "Bearer test-key");
      const body = JSON.parse(String(request?.body));
      assert.equal(body.model, "qwen3-vl-plus");
      assert.equal(body.enable_thinking, false);
      assert.equal(body.stream, false);
      assert.deepEqual(body.response_format, { type: "json_object" });
      assert.equal(body.messages[0].content.filter((part: { type: string }) => part.type === "image_url").length, 3);
      assert.equal(body.messages[0].content[1].image_url.url, `data:image/jpeg;base64,${Buffer.from("image-bytes").toString("base64")}`);
      return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
        usable: true, majorCategory: "animal", minorCategory: "cat", tags: ["playful"], riskTags: [],
        confidence: 0.93, reason: "A cat playing.",
      }) } }] }));
    },
  });
  assert.equal(classification.confidence, 0.93);
  assert.deepEqual(classification.labels, ["大类:动物萌宠", "小类:猫", "玩耍"]);
});

test("配置为 dashscope 时不会调用 Gemini 或本地模型", async () => {
  const expected = { items: [] };
  const result = await classifyAnimalFeedByConfiguredVision(expected, {
    provider: "dashscope",
    dashscopeFilter: async (input) => { assert.equal(input, expected); return input; },
    geminiFilter: async () => { throw new Error("不应调用 Gemini"); },
    localFilter: async () => { throw new Error("不应调用本地模型"); },
  });
  assert.equal(result, expected);
});

test("百炼错误会解释免费额度、隐藏密钥且不自动重试", async () => {
  const key = "test/secret+key";
  for (const [body, expected] of [
    [JSON.stringify({ error: { code: "AllocationQuota.FreeTierOnly", message: "quota" } }), /免费额度已耗尽或到期/],
    [JSON.stringify({ error: { code: "InvalidApiKey", message: `${key} ${encodeURIComponent(key)}` } }), /InvalidApiKey：\[REDACTED\] \[REDACTED\]/],
    ["<html>bad gateway</html>", /百炼图像分类请求失败：403$/],
  ] as const) {
    let calls = 0;
    await assert.rejects(classifyDashScopeEvidenceFrames({ title: "cat", frames }, {
      apiKey: key, readFile: () => Buffer.from("image"),
      fetch: async () => { calls++; return new Response(body, { status: 403 }); },
    }), expected);
    assert.equal(calls, 1);
  }
});

test("百炼拒绝缺少密钥、越界帧、截断及非 JSON 响应", async () => {
  const noFetch = async (): Promise<Response> => { throw new Error("不应请求网络"); };
  await assert.rejects(classifyDashScopeEvidenceFrames({ title: "", frames }, { apiKey: "", fetch: noFetch }), /DASHSCOPE_API_KEY/);
  await assert.rejects(classifyDashScopeEvidenceFrames({ title: "", frames: [] }, { apiKey: "test", fetch: noFetch }), /一到三帧/);
  await assert.rejects(classifyDashScopeEvidenceFrames({ title: "", frames: [...frames, frames[0]] }, { apiKey: "test", fetch: noFetch }), /一到三帧/);
  await assert.rejects(classifyDashScopeEvidenceFrames({ title: "", frames: [{ path: "/generated/animal/feed-evidence/../../secret.jpg", seconds: 0 }] }, { apiKey: "test", fetch: noFetch }), /路径无效/);
  for (const [choice, expected] of [
    [{ finish_reason: "length", message: { content: "{}" } }, /输出被截断/],
    [{ finish_reason: "stop", message: { content: "not json" } }, /未返回有效分类 JSON/],
    [{ finish_reason: "content_filter", message: { content: null } }, /安全审核拦截/],
  ] as const) {
    await assert.rejects(classifyDashScopeEvidenceFrames({ title: "cat", frames }, {
      apiKey: "test", readFile: () => Buffer.from("image"),
      fetch: async () => new Response(JSON.stringify({ choices: [choice] })),
    }), expected);
  }
});

test("百炼审核拦截仅跳过当前视频，保留警告并继续识别下一条", async () => {
  const items = ["blocked", "safe"].map((title) => ({
    title, sourceUrl: `https://www.tiktok.com/@test/video/${title}`, creatorName: "test",
    discoveryMethod: "feed" as const, evidenceFrames: frames,
  }));
  for (const code of ["data_inspection_failed", "DataInspectionFailed", "InputDataInspectionFailed", "OutputDataInspectionFailed", "content_filter"]) {
    let calls = 0;
    const result = await classifyAnimalFeedByDashScope({ items }, {
      apiKey: "test", readFile: () => Buffer.from("image"),
      fetch: async () => {
        calls++;
        if (calls === 1) return code === "content_filter"
          ? new Response(JSON.stringify({ choices: [{ finish_reason: code }] }))
          : new Response(JSON.stringify({ error: { code, message: "Input image data may contain inappropriate content." } }), { status: 400 });
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
          usable: true, majorCategory: "animal", minorCategory: "cat", tags: [], sceneTags: [], formatTags: ["真人实拍"], riskTags: [], confidence: 0.9, reason: "真实猫",
        }) } }] }));
      },
    });
    assert.equal(calls, 2);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].title, "safe");
    assert.match(result.warnings?.[0] ?? "", /blocked.*安全审核拦截/);
  }
  let calls = 0;
  await assert.rejects(classifyAnimalFeedByDashScope({ items }, {
    apiKey: "test", readFile: () => Buffer.from("image"),
    fetch: async () => { calls++; return new Response(JSON.stringify({ error: { code: "InvalidApiKey" } }), { status: 401 }); },
  }), /401/);
  assert.equal(calls, 1);
});
