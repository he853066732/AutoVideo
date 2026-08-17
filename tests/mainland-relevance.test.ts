import assert from "node:assert/strict";
import test from "node:test";

type MainlandModule = {
  parseMainlandKeywords?: (source: string) => string[];
  calculateMainlandRelevance?: (
    input: { title: string; body: string },
    keywords: string[],
  ) => number;
  combineHotAndMainlandScore?: (
    hotScore: number,
    mainlandRelevance: number,
    weight?: number,
  ) => number;
};

async function loadModule(): Promise<MainlandModule> {
  try {
    return await import("../lib/mainland-relevance") as MainlandModule;
  } catch {
    return {};
  }
}

test("大陆相关关键词配置忽略注释空行和大小写重复", async () => {
  const ranking = await loadModule();
  assert.equal(typeof ranking.parseMainlandKeywords, "function", "应提供大陆相关关键词解析器");

  assert.deepEqual(
    ranking.parseMainlandKeywords!("# 地域\n中国\n\n中國\nDeepSeek\ndeepseek\n"),
    ["中国", "中國", "DeepSeek"],
  );
});

test("大陆相关性标题权重高于正文且同一关键词不重复累计", async () => {
  const ranking = await loadModule();
  assert.equal(typeof ranking.calculateMainlandRelevance, "function", "应提供大陆相关性评分器");
  const keywords = ["中国", "小米", "北京", "微信", "华为"];

  assert.equal(
    ranking.calculateMainlandRelevance!(
      { title: "小米在中国发布新品", body: "发布会位于北京，通过微信直播，并与华为生态合作" },
      keywords,
    ),
    90,
  );
  assert.equal(
    ranking.calculateMainlandRelevance!({ title: "中国中国中国", body: "无其他内容" }, keywords),
    45,
  );
  assert.equal(
    ranking.calculateMainlandRelevance!({ title: "普通标题", body: "北京与微信" }, keywords),
    20,
  );
});

test("大陆相关性在不降低原热度的前提下生成零到九十九综合分", async () => {
  const ranking = await loadModule();
  assert.equal(typeof ranking.combineHotAndMainlandScore, "function", "应提供综合分计算器");

  assert.equal(ranking.combineHotAndMainlandScore!(70, 0, 0.45), 70);
  assert.equal(ranking.combineHotAndMainlandScore!(70, 100, 0.45), 83);
  assert.equal(ranking.combineHotAndMainlandScore!(99, 100, 0.45), 99);
  assert.equal(ranking.combineHotAndMainlandScore!(70, 100, 0), 70);
  assert.equal(ranking.combineHotAndMainlandScore!(70, 100, 2), 99);
});
