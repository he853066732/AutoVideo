import assert from "node:assert/strict";
import test from "node:test";

import { parseAnimalSourceUrl } from "../lib/animal-video/source-url";

test("四个平台的标准链接会返回稳定平台和内容 ID", () => {
  assert.deepEqual(
    parseAnimalSourceUrl("https://www.youtube.com/watch?v=abc_DEF-12&utm_source=share#top"),
    {
      platform: "youtube",
      externalId: "abc_DEF-12",
      normalizedUrl: "https://www.youtube.com/watch?v=abc_DEF-12",
    },
  );
  assert.equal(
    parseAnimalSourceUrl("https://www.tiktok.com/@cat/video/741234567890").externalId,
    "741234567890",
  );
  assert.equal(
    parseAnimalSourceUrl("https://www.douyin.com/video/751234567890").externalId,
    "751234567890",
  );
  assert.equal(
    parseAnimalSourceUrl("https://www.xiaohongshu.com/explore/66a981250000000009017750").externalId,
    "66a981250000000009017750",
  );
});

test("四个平台的分享短链接会被接受并产生确定来源键", () => {
  const youtube = parseAnimalSourceUrl("https://youtu.be/abc_DEF-12?si=tracking");
  assert.equal(youtube.platform, "youtube");
  assert.equal(youtube.externalId, "abc_DEF-12");

  const tiktok = parseAnimalSourceUrl("https://vt.tiktok.com/ZSFakeCode/");
  const douyin = parseAnimalSourceUrl("https://v.douyin.com/AbCdE12/");
  const xiaohongshu = parseAnimalSourceUrl("https://xhslink.com/a/AbCdE12");
  assert.match(tiktok.externalId, /^url-[a-f0-9]{24}$/);
  assert.match(douyin.externalId, /^url-[a-f0-9]{24}$/);
  assert.match(xiaohongshu.externalId, /^url-[a-f0-9]{24}$/);
  assert.equal(
    parseAnimalSourceUrl("https://v.douyin.com/AbCdE12/?utm_source=copy").externalId,
    douyin.externalId,
  );
});

test("来源链接必须是受支持主机上的 HTTPS 地址", () => {
  assert.throws(
    () => parseAnimalSourceUrl("http://youtube.com/watch?v=abc"),
    /HTTPS/,
  );
  assert.throws(
    () => parseAnimalSourceUrl("https://youtube.com.evil.example/watch?v=abc"),
    /暂不支持/,
  );
  assert.throws(
    () => parseAnimalSourceUrl("https://example.com/cat.mp4"),
    /暂不支持/,
  );
  assert.throws(() => parseAnimalSourceUrl("not a url"), /有效链接/);
});

test("标准链接缺少内容 ID 时不会生成错误候选", () => {
  assert.throws(
    () => parseAnimalSourceUrl("https://www.youtube.com/watch"),
    /视频 ID/,
  );
  assert.throws(
    () => parseAnimalSourceUrl("https://www.tiktok.com/@cat/video/"),
    /视频 ID/,
  );
});
