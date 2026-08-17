import type { Locator, Page } from "playwright-core";

async function firstVisible(page: Page, selectors: string[], timeoutMs = 1_500) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    try {
      await locator.waitFor({ state: "visible", timeout: timeoutMs });
      return locator;
    } catch {
      // Continue through selectors because creator portals change markup frequently.
    }
  }
  return undefined;
}

export async function requireVisible(
  page: Page,
  selectors: string[],
  label: string,
  timeoutMs = 2_500,
): Promise<Locator> {
  const locator = await firstVisible(page, selectors, timeoutMs);
  if (!locator) throw new Error(`没有找到${label}，页面结构可能已更新`);
  return locator;
}

export async function hasVisible(page: Page, selectors: string[], timeoutMs = 600) {
  return Boolean(await firstVisible(page, selectors, timeoutMs));
}

export async function waitForAnyVisible(
  page: Page,
  selectors: string[],
  timeoutMs: number,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const locator = await firstVisible(page, selectors, 500);
    if (locator) return locator;
    await page.waitForTimeout(300);
  }
  return undefined;
}

export async function fillFirst(
  page: Page,
  selectors: string[],
  value: string,
  label: string,
) {
  const locator = await requireVisible(page, selectors, label);
  await locator.fill(value);
  return locator;
}

export async function clickFirst(page: Page, selectors: string[], label: string) {
  const locator = await requireVisible(page, selectors, label);
  await locator.click();
  return locator;
}

export async function requireClickable(
  page: Page,
  selectors: string[],
  label: string,
  timeoutMs: number,
  stabilityMs = 1_000,
) {
  const deadline = Date.now() + timeoutMs;
  let stableSelector: string | undefined;
  let stableSince = 0;
  while (Date.now() < deadline) {
    let candidateFound = false;
    for (const selector of selectors) {
      const locator = page.locator(selector).first();
      try {
        await locator.waitFor({
          state: "visible",
          timeout: Math.max(1, Math.min(500, deadline - Date.now())),
        });
        const disabled = await locator.evaluate((element) => {
          const nativeDisabled = "disabled" in element && Boolean(
            (element as HTMLButtonElement | HTMLInputElement).disabled,
          );
          const ariaDisabled = element.getAttribute("aria-disabled") === "true";
          const classDisabled = [...element.classList].some((name) => /disabled/i.test(name));
          return nativeDisabled || ariaDisabled || classDisabled;
        });
        if (disabled) continue;
        await locator.click({
          trial: true,
          timeout: Math.max(1, Math.min(500, deadline - Date.now())),
        });
        candidateFound = true;
        if (stableSelector !== selector) {
          stableSelector = selector;
          stableSince = Date.now();
        }
        if (Date.now() - stableSince >= stabilityMs) return locator;
        break;
      } catch {
        // Keep polling while uploads or platform-side processing leave the button disabled.
      }
    }
    if (!candidateFound) {
      stableSelector = undefined;
      stableSince = 0;
    }
    await page.waitForTimeout(100);
  }
  throw new Error(`没有找到可点击的${label}，页面结构可能已更新或平台仍在处理中`);
}

export async function setInputFilesFirst(
  page: Page,
  selectors: string[],
  filePath: string,
  label: string,
) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if ((await locator.count()) > 0) {
      await locator.setInputFiles(filePath);
      return locator;
    }
  }
  throw new Error(`没有找到${label}，页面结构可能已更新`);
}

export async function fillContentEditable(locator: Locator, value: string) {
  await locator.click();
  await locator.press("Control+A");
  await locator.fill(value);
}
