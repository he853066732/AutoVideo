import type { Page } from "playwright-core";
import { parseAnimalSourceUrl } from "../source-url";

export function tikTokLikeState(pressed: string | null, label: string | null): boolean | undefined {
  if (pressed === "true") return true;
  if (pressed === "false") return false;
  if (/^(unlike|取消点赞|取消赞)(\b|\s|$)/i.test(label ?? "")) return true;
  if (/^(like|点赞)(\b|\s|$)/i.test(label ?? "")) return false;
  return undefined;
}

export async function likeCurrentTikTokVideo(page: Page, sourceUrl: string) {
  const { externalId } = parseAnimalSourceUrl(sourceUrl);
  // Scope the action to the captured video's card, never a page-wide first button.
  const card = page.locator('[data-e2e="feed-video"]').filter({
    has: page.locator(`[id^="xgwrapper-"][id$="-${externalId}"]`),
  });
  if (await card.count() !== 1) throw new Error("无法唯一确认当前视频，未点赞");
  let actionRoot = card;
  for (let depth = 0; depth < 5; depth++) {
    const parent = actionRoot.locator("..");
    if (!await parent.evaluate((element) => element !== document.body && element !== document.documentElement && element.querySelectorAll("video").length === 1)) break;
    actionRoot = parent;
  }
  const button = actionRoot.locator('button[data-e2e="like-icon"], [data-e2e="like-icon"] button, button:has([data-e2e="like-icon"])');
  if (await button.count() !== 1 || !await button.isVisible()) throw new Error("无法确认点赞按钮，未点赞");
  const state = async () => tikTokLikeState(await button.getAttribute("aria-pressed"), await button.getAttribute("aria-label"));
  const before = await state();
  if (before === true) return "already-liked" as const;
  if (before === undefined) throw new Error("无法确认已赞状态，未点赞");
  await button.click({ timeout: 5_000 });
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (await state() === true) return "liked" as const;
    await page.waitForTimeout(300);
  }
  throw new Error("点赞未确认成功，请检查登录或安全验证");
}
