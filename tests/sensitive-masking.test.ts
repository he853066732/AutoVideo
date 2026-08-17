import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  loadSensitiveMaskingConfig,
  parseBlockedWords,
  renderMaskedText,
  segmentSensitiveText,
} from "../lib/sensitive-masking";

test("masking config loads UTF-8 words and embeds a local JPEG", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "ptt-mask-config-"));
  try {
    const blockedWordsPath = path.join(directory, "words.txt");
    const taiwanImagePath = path.join(directory, "frog.jpg");
    writeFileSync(blockedWordsPath, "# 注释\n词一\n词二\n词一\n", "utf8");
    writeFileSync(taiwanImagePath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

    assert.deepEqual(
      loadSensitiveMaskingConfig({ blockedWordsPath, taiwanImagePath }),
      {
        blockedWords: ["词一", "词二"],
        taiwanImageDataUrl: "data:image/jpeg;base64,/9j/2Q==",
      },
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
});

test("missing optional masking files keep special replacements available", () => {
  const directory = path.join(tmpdir(), "ptt-mask-config-does-not-exist");
  assert.deepEqual(
    loadSensitiveMaskingConfig({
      blockedWordsPath: path.join(directory, "words.txt"),
      taiwanImagePath: path.join(directory, "frog.jpg"),
    }),
    { blockedWords: [], taiwanImageDataUrl: undefined },
  );
});

test("empty environment overrides still use the project masking defaults", () => {
  const previousWordsPath = process.env.BLOCKED_WORDS_PATH;
  const previousImagePath = process.env.PTT_TAIWAN_REPLACEMENT_IMAGE;
  process.env.BLOCKED_WORDS_PATH = "";
  process.env.PTT_TAIWAN_REPLACEMENT_IMAGE = "";
  try {
    const config = loadSensitiveMaskingConfig();
    assert.ok(config.blockedWords.includes("台独"));
    assert.ok(config.blockedWords.includes("做证件"));
    assert.match(config.taiwanImageDataUrl ?? "", /^data:image\/jpeg;base64,/);
  } finally {
    if (previousWordsPath === undefined) delete process.env.BLOCKED_WORDS_PATH;
    else process.env.BLOCKED_WORDS_PATH = previousWordsPath;
    if (previousImagePath === undefined) delete process.env.PTT_TAIWAN_REPLACEMENT_IMAGE;
    else process.env.PTT_TAIWAN_REPLACEMENT_IMAGE = previousImagePath;
  }
});

test("blocked-word config ignores comments, whitespace, and duplicates", () => {
  assert.deepEqual(
    parseBlockedWords("  普通禁词  \r\n# 说明\r\n\r\n另一个词\r\n普通禁词\r\n"),
    ["普通禁词", "另一个词"],
  );
});

test("special replacements override the matching part of a longer blocked phrase", () => {
  assert.deepEqual(
    segmentSensitiveText("中国、台灣、普通禁词、独立台湾", ["普通禁词", "独立台湾"]),
    [
      { kind: "china", text: "中国" },
      { kind: "plain", text: "、" },
      { kind: "taiwan", text: "台灣" },
      { kind: "plain", text: "、" },
      { kind: "block", text: "普通禁词" },
      { kind: "plain", text: "、" },
      { kind: "block", text: "独立" },
      { kind: "taiwan", text: "台湾" },
    ],
  );
});

test("the formal Traditional spelling of Taiwan uses the same image replacement", () => {
  assert.deepEqual(segmentSensitiveText("臺灣", []), [
    { kind: "taiwan", text: "臺灣" },
  ]);
});

test("masked markup hides original terms, escapes plain HTML, and embeds the Taiwan image", () => {
  const html = renderMaskedText(
    "<中國>与台湾及普通禁词",
    ["普通禁词"],
    "data:image/jpeg;base64,abc123",
  );

  assert.match(html, /^&lt;/);
  assert.match(html, /data-mask-kind="china"/);
  assert.match(html, />大陆</);
  assert.match(html, /data-mask-kind="taiwan"/);
  assert.match(html, /src="data:image\/jpeg;base64,abc123"/);
  assert.match(html, /data-mask-kind="block"/);
  assert.match(html, /&gt;与/);
  assert.doesNotMatch(html, /中國|台湾|普通禁词/);
});
