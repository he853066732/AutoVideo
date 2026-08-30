import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseVisionClassification } from "../lib/animal-video/gemini-vision";
import { VISION_CATEGORY_NAMES, VISION_RISK_NAMES } from "../lib/animal-video/vision-language";

test("简体中文分类保留描述并映射稳定代码，中文风险不会漏过滤", () => {
  for (const [code, label] of Object.entries(VISION_CATEGORY_NAMES)) {
    const result = parseVisionClassification({ usable: true, majorCategory: label, minorCategory: "猫咪玩耍",
      tags: ["室内", "追逐"], riskTags: [], confidence: 0.9, reason: "画面中猫咪在室内追逐玩具。" });
    assert.equal(result.majorCategory, code);
    assert.equal(result.reason, "画面中猫咪在室内追逐玩具。");
    assert.ok(result.labels.includes("小类:猫咪玩耍"));
  }
  const result = parseVisionClassification({ usable: false, majorCategory: "其他", minorCategory: "风险画面",
    tags: [], riskTags: Object.values(VISION_RISK_NAMES), confidence: 0.9, reason: "测试风险标签映射。" });
  assert.deepEqual(result.riskTags, Object.keys(VISION_RISK_NAMES));
});

test("所有视觉入口使用统一简体中文约束且无英文输出要求", () => {
  for (const name of ["codex", "gemini", "local", "dashscope"]) {
    const source = readFileSync(`lib/animal-video/${name}-vision.ts`, "utf8");
    assert.match(source, /\+ VISION_CHINESE_INSTRUCTION \+/);
    assert.doesNotMatch(source, /lowercase English|max 20 English words/);
  }
});
