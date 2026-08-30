import assert from "node:assert/strict";
import test from "node:test";
import { matchesAutoLikeCategories, parseAutoLikeCategories } from "../lib/animal-video/auto-like";
import { likeCurrentTikTokVideo, tikTokLikeState } from "../lib/animal-video/discovery/tiktok-like";
import { chromium } from "playwright-core";
import { resolveBrowserExecutable } from "../lib/browser-executable";
import { currentTikTokVideoCandidates } from "../lib/animal-video/discovery/tiktok-feed";

test("点赞分类校验、去重，默认关闭", () => {
  assert.deepEqual(parseAutoLikeCategories(undefined), []);
  assert.deepEqual(parseAutoLikeCategories([" 猫 ", "猫", "SWIMMING"]), ["猫", "swimming"]);
  for (const value of [null, "猫", [""], [123], Array(21).fill("猫"), ["x".repeat(51)]]) {
    assert.throws(() => parseAutoLikeCategories(value), /分类无效/);
  }
});

test("大类、小类或标签命中任意一项，禁止子串误匹配", () => {
  const labels = ["大类:动物", "小类:猫", "可爱", "风险:新闻"];
  assert.equal(matchesAutoLikeCategories(labels, ["自然", "猫"]), true);
  assert.equal(matchesAutoLikeCategories(labels, ["动物"]), true);
  assert.equal(matchesAutoLikeCategories(labels, ["可爱"]), true);
  assert.equal(matchesAutoLikeCategories(labels, ["动", "新闻"]), false);
  assert.equal(matchesAutoLikeCategories(labels, []), false);
  assert.equal(matchesAutoLikeCategories(undefined, ["猫"]), false);
});

test("场景和形式标签也可按完整名称触发点赞", () => {
  assert.equal(matchesAutoLikeCategories(["场景:室内", "形式:真人实拍"], ["室内"]), true);
  assert.equal(matchesAutoLikeCategories(["场景:室内", "形式:真人实拍"], ["真人实拍"]), true);
});

test("仅明确未点赞才允许点击，未知状态不能猜测", () => {
  assert.equal(tikTokLikeState("true", "Like"), true);
  assert.equal(tikTokLikeState(null, "Unlike"), true);
  assert.equal(tikTokLikeState(null, "取消点赞"), true);
  assert.equal(tikTokLikeState("false", null), false);
  assert.equal(tikTokLikeState(null, "Like video"), false);
  assert.equal(tikTokLikeState(null, null), undefined);
  assert.equal(tikTokLikeState(null, "123"), undefined);
});

test("离线浏览器：只点对应视频，重复运行不取消赞，未知状态不点击", async (context) => {
  let executablePath: string;
  try { executablePath = resolveBrowserExecutable(); }
  catch { context.skip("未安装浏览器，跳过离线 DOM 验证"); return; }
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<section data-e2e="feed-video"><div id="xgwrapper-0-741234567890"></div>
      <button data-e2e="like-icon" aria-pressed="false" onclick="this.setAttribute('aria-pressed', this.getAttribute('aria-pressed') === 'true' ? 'false' : 'true')">Like</button></section>
      <section data-e2e="feed-video"><div id="xgwrapper-0-741234567891"></div><button data-e2e="like-icon">Unknown</button></section>`);
    const url = "https://www.tiktok.com/@test/video/741234567890";
    assert.equal(await likeCurrentTikTokVideo(page, url), "liked");
    assert.equal(await likeCurrentTikTokVideo(page, url), "already-liked");
    await assert.rejects(likeCurrentTikTokVideo(page, "https://www.tiktok.com/@test/video/741234567891"), /已赞状态/);
    await assert.rejects(likeCurrentTikTokVideo(page, "https://www.tiktok.com/@test/video/741234567892"), /唯一确认/);
    await page.setContent(`<a href="https://www.tiktok.com/@wrong/video/741234567899">Unrelated</a>
      <section data-e2e="feed-video" style="position:fixed;top:-290px"><video style="width:300px;height:300px"></video><div id="xgwrapper-0-741234567890"></div></section>
      <article data-e2e="feed-video" style="position:fixed;top:100px"><video style="width:300px;height:300px"></video><div id="xgwrapper-0-741234567891"></div>
      <a href="https://www.tiktok.com/@test" data-e2e="video-author-avatar">test</a><strong data-e2e="like-count">1.2K</strong><h1>Current video</h1></article>`);
    const current = await currentTikTokVideoCandidates(page);
    assert.equal(current.videoIndex, 1);
    assert.equal(current.playerId, "xgwrapper-0-741234567891");
    assert.equal(current.likeText, "1.2K");
    assert.equal(current.title, "Current video");
    assert.equal(current.ready, false);
    assert.equal(current.candidates.some((url) => url.includes("@wrong")), false);
    await page.locator('[data-e2e="like-count"]').evaluate((element) => element.remove());
    assert.equal((await currentTikTokVideoCandidates(page)).likeText, undefined);
    await page.setContent(`<main><div class="item"><section data-e2e="feed-video"><video style="width:300px;height:300px"></video><div id="xgwrapper-0-741234567890"></div></section>
      <aside><button data-e2e="like-icon" aria-pressed="false" onclick="this.setAttribute('aria-pressed','true')"><strong data-e2e="like-count">2.3K</strong></button></aside></div>
      <div class="item"><section data-e2e="feed-video"><video style="width:300px;height:300px"></video></section><strong data-e2e="like-count">99K</strong></div></main>`);
    assert.equal((await currentTikTokVideoCandidates(page)).likeText, "2.3K");
    assert.equal(await likeCurrentTikTokVideo(page, url), "liked");
    await page.locator('[data-e2e="like-count"]').first().evaluate((element) => element.remove());
    await page.locator('button').evaluate((element) => element.setAttribute("aria-label", "Like video, 2.3K likes"));
    assert.equal((await currentTikTokVideoCandidates(page)).likeText, "2.3K");
    await page.locator('button').evaluate((element) => element.removeAttribute("aria-label"));
    assert.equal((await currentTikTokVideoCandidates(page)).likeText, undefined);
  } finally { await browser.close(); }
});
