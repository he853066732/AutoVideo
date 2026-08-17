import type { Locator, Page, Response } from "playwright-core";

import type { PublicationPlatform } from "../../types";
import {
  fillFirst,
  hasVisible,
  requireClickable,
  requireVisible,
  setInputFilesFirst,
  waitForAnyVisible,
} from "../dom";
import {
  ActionRequiredError,
  LoginRequiredError,
  PublishUncertainError,
} from "../errors";
import { platformPublishConfig } from "../platform-config";
import type { PublishAdapterContext } from "../types";

export interface AdapterOptions {
  autoSubmit?: boolean;
  saveDraftOnVerification?: boolean;
  entryTimeoutMs?: number;
  uploadTimeoutMs?: number;
  successTimeoutMs?: number;
  verificationTimeoutMs?: number;
}

export interface PublishResult {
  status: "composed" | "drafted" | "submitted";
  externalUrl?: string;
}

export async function saveConfiguredDraft(
  page: Page,
  platform: PublicationPlatform,
) {
  const config = platformPublishConfig[platform];
  const draftConfirmed = async () => (
    config.draftSuccessUrlPatterns.some((pattern) => page.url().includes(pattern))
    || await hasVisible(page, config.draftSuccessSignals, 300)
  );
  if (platform !== "douyin" && await draftConfirmed()) return;
  for (const selector of platformPublishConfig[platform].riskControlDismissButtons) {
    const dismiss = page.locator(selector).first();
    try {
      await dismiss.waitFor({ state: "visible", timeout: 300 });
      await dismiss.evaluate((element) => (element as HTMLElement).click());
      await page.waitForTimeout(500);
      break;
    } catch {
      // Not every verification widget exposes a dismiss action.
    }
  }
  if (platform === "douyin" && await hasVisible(
    page,
    ["text=你还有上次未发布的视频"],
    500,
  )) {
    const resume = await requireVisible(page, ["text=继续编辑"], "抖音继续编辑按钮", 5_000);
    await resume.click();
    await waitForDouyinVideoReady(page, 30 * 60 * 1_000);
  } else if (await draftConfirmed()) {
    return;
  }
  const button = await requireVisible(
    page,
    platformPublishConfig[platform].draftButtons,
    `${platform}保存草稿按钮`,
    5_000,
  );
  try {
    await button.click({ timeout: 5_000 });
  } catch {
    await button.evaluate((element) => (element as HTMLElement).click());
  }
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    if (await draftConfirmed()) return;
    await page.waitForTimeout(300);
  }
  throw new ActionRequiredError(`${platform} 已尝试保存草稿，但平台没有返回保存成功结果`);
}

async function setCoverInputIfPresent(page: Page, selectors: string[], coverPath: string) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if ((await locator.count()) > 0) {
      await locator.setInputFiles(coverPath);
      return true;
    }
  }
  return false;
}

export async function uploadConfiguredCover(
  page: Page,
  platform: PublicationPlatform,
  coverPath: string,
) {
  const config = platformPublishConfig[platform];
  let uploaded = await setCoverInputIfPresent(page, config.coverInputs, coverPath);
  if (!uploaded) {
    const trigger = await waitForAnyVisible(page, config.coverTriggers, 30_000);
    if (!trigger) throw new Error(`没有找到${platform}封面上传入口，页面结构可能已更新`);
    await trigger.click();
    for (let attempt = 0; attempt < 10 && !uploaded; attempt += 1) {
      uploaded = await setCoverInputIfPresent(page, config.coverInputs, coverPath);
      if (!uploaded) await page.waitForTimeout(300);
    }
  }
  if (!uploaded) throw new Error(`没有找到${platform}封面图片控件，页面结构可能已更新`);

  for (const selector of config.coverConfirmButtons) {
    const button = page.locator(selector).first();
    try {
      await button.waitFor({ state: "visible", timeout: 300 });
      await button.click({ timeout: 30_000 });
      break;
    } catch {
      // Some portals apply the selected cover immediately without a confirmation button.
    }
  }
}

function isLoginUrl(url: string) {
  return /passport|\/login(?:[./?]|$)|login\./i.test(url);
}

async function hasExistingInput(page: Page, selectors: string[]) {
  for (const selector of selectors) {
    if ((await page.locator(selector).first().count()) > 0) return true;
  }
  return false;
}

export async function waitForPortalUploadEntry(
  page: Page,
  platform: PublicationPlatform,
  timeoutMs: number,
) {
  const config = platformPublishConfig[platform];
  const deadline = Date.now() + timeoutMs;
  do {
    if (isLoginUrl(page.url())) {
      throw new LoginRequiredError(`${platform} 尚未登录，请先完成扫码登录`);
    }
    if (await hasExistingInput(page, config.uploadInputs)) return;
    if (await hasVisible(page, config.loginSignals, 150)) {
      throw new LoginRequiredError(`${platform} 尚未登录，请先完成扫码登录`);
    }
    if (await hasVisible(page, config.uploadTriggers, 150)) return;
    await page.waitForTimeout(300);
  } while (Date.now() < deadline);

  if (isLoginUrl(page.url()) || await hasVisible(page, config.loginSignals, 150)) {
    throw new LoginRequiredError(`${platform} 尚未登录，请先完成扫码登录`);
  }
  throw new Error(`${platform} 投稿页面加载失败或上传入口未出现`);
}

export async function openWechatVideoComposer(page: Page, timeoutMs: number) {
  await page.goto("https://channels.weixin.qq.com/platform/post/list", {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  const publishEntry = await waitForAnyVisible(page, [
    "button:has-text('发表视频')",
    "[role='button']:has-text('发表视频')",
    "text=发表视频",
  ], timeoutMs);
  if (!publishEntry) throw new Error("视频号视频管理页加载失败或发表视频入口未出现");
  await publishEntry.click();
  await waitForPortalUploadEntry(page, "wechat_channels", timeoutMs);
}

export async function dismissConfiguredUploadOverlays(
  page: Page,
  platform: PublicationPlatform,
) {
  const selectors = platformPublishConfig[platform].preUploadDismissButtons;
  for (const selector of selectors) {
    const button = page.locator(selector).first();
    try {
      await button.waitFor({ state: "visible", timeout: 350 });
      await button.click();
      await page.waitForTimeout(200);
      return true;
    } catch {
      // The first-use overlay is not shown on every session.
    }
  }
  return false;
}

export async function uploadConfiguredVideo(
  page: Page,
  platform: PublicationPlatform,
  videoPath: string,
) {
  const config = platformPublishConfig[platform];
  let trigger: Locator | undefined;
  for (const selector of config.uploadTriggers) {
    const candidate = page.locator(selector).first();
    try {
      await candidate.waitFor({ state: "visible", timeout: 250 });
      trigger = candidate;
      break;
    } catch {
      // Keep looking before falling back to a hidden file input.
    }
  }
  if (trigger) {
    try {
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser", { timeout: 3_000 }),
        trigger.click(),
      ]);
      await chooser.setFiles(videoPath);
      return;
    } catch {
      // Some versions expose a hidden file input only after the visible entry is clicked.
    }
  }
  await setInputFilesFirst(page, config.uploadInputs, videoPath, "视频上传控件");
}

export async function waitForDouyinVideoReady(page: Page, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  let uploadStarted = false;
  let readySince = 0;
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => {
      const text = document.body.innerText;
      const uploadInProgress = text.includes("上传过程中请不要删除/移动文件")
        || text.includes("取消上传")
        || Boolean(document.querySelector("[class*='upload-progress']"));
      const detecting = text.includes("检测中")
        || Boolean(document.querySelector("[class*='progressing']"));
      const previewPresent = Boolean(document.querySelector("video"))
        || (text.includes("预览视频") && text.includes("重新上传"));
      const failed = /上传失败|检测失败|处理失败|视频检测未通过/.exec(text)?.[0];
      return {
        started: uploadInProgress || detecting || previewPresent,
        ready: previewPresent && !uploadInProgress && !detecting,
        failed,
      };
    });
    if (state.failed) {
      throw new ActionRequiredError(`抖音视频上传或检测失败：${state.failed}`);
    }
    if (state.started) uploadStarted = true;
    if (uploadStarted && state.ready) {
      if (!readySince) readySince = Date.now();
      if (Date.now() - readySince >= 500) return;
    } else {
      readySince = 0;
    }
    await page.waitForTimeout(100);
  }
  throw new Error("抖音视频上传或检测超时");
}

export async function bilibiliUploadFailure(response: Response) {
  if (!response.url().includes("member.bilibili.com/preupload") || response.status() < 400) {
    return undefined;
  }
  try {
    const body = await response.json() as { message?: unknown; info?: unknown };
    if (typeof body.message === "string" && body.message.trim()) return body.message.trim();
    if (typeof body.info === "string" && body.info.trim()) return body.info.trim();
  } catch {
    // A non-JSON platform error will still be handled by the ordinary upload timeout.
  }
  return undefined;
}

export async function waitForRiskControlResolution(
  page: Page,
  platform: PublicationPlatform,
  timeoutMs: number,
  stage: string,
) {
  const signals = platformPublishConfig[platform].riskControlSignals;
  if (!await hasVisible(page, signals, 500)) return false;
  if (timeoutMs <= 0) {
    throw new ActionRequiredError(`${platform} 在${stage}要求安全验证`);
  }

  console.warn(`${platform} 在${stage}要求安全验证，请在可见浏览器中完成；最多等待 ${timeoutMs}ms。`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await page.waitForTimeout(1_000);
    if (!await hasVisible(page, signals, 300)) return true;
  }
  throw new ActionRequiredError(`${platform} 在${stage}要求安全验证，等待人工完成超时`);
}

function defaultVerificationTimeoutMs() {
  if (process.env.PUBLISH_HEADLESS === "1") return 0;
  const configured = Number(process.env.PUBLISH_VERIFICATION_WAIT_MS);
  return Number.isFinite(configured) && configured >= 0 ? configured : 5 * 60 * 1_000;
}

async function waitForSubmissionOutcome(
  page: Page,
  platform: PublicationPlatform,
  timeoutMs: number,
  verificationTimeoutMs: number,
  expectedTitle?: string,
) {
  const config = platformPublishConfig[platform];
  let deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const successUrlMatched = config.successUrlPatterns.some(
      (pattern) => page.url().includes(pattern),
    );
    if (successUrlMatched && platform !== "douyin") return true;
    if (successUrlMatched && expectedTitle) {
      try {
        const normalize = (value: string) => value.replace(/[\s\u200b-\u200d\ufeff]/g, "");
        const body = await page.locator("body").innerText({ timeout: 500 });
        if (normalize(body).includes(normalize(expectedTitle))) return true;
      } catch {
        // The management page may still be loading; keep waiting for the work card.
      }
    }
    if (await hasVisible(page, config.successSignals, 500)) return true;
    const verificationStartedAt = Date.now();
    const verificationResolved = await waitForRiskControlResolution(
      page,
      platform,
      verificationTimeoutMs,
      "提交时",
    );
    if (verificationResolved) deadline += Date.now() - verificationStartedAt;
    await page.waitForTimeout(500);
  }
  return false;
}

export async function finalizePortalSubmission(
  page: Page,
  platform: PublicationPlatform,
  options: {
    successTimeoutMs: number;
    verificationTimeoutMs: number;
    saveDraftOnVerification: boolean;
    expectedTitle?: string;
  },
): Promise<PublishResult> {
  let success = false;
  try {
    success = await waitForSubmissionOutcome(
      page,
      platform,
      options.successTimeoutMs,
      options.verificationTimeoutMs,
      options.expectedTitle,
    );
  } catch (error) {
    if (!options.saveDraftOnVerification || !(error instanceof ActionRequiredError)) throw error;
    await saveConfiguredDraft(page, platform);
    return { status: "drafted" };
  }
  if (!success) {
    if (await hasVisible(page, platformPublishConfig[platform].riskControlSignals, 1_000)) {
      if (options.saveDraftOnVerification) {
        await saveConfiguredDraft(page, platform);
        return { status: "drafted" };
      }
      throw new ActionRequiredError(`${platform} 在提交时要求安全验证`);
    }
    throw new PublishUncertainError(`${platform} 已点击发布，但未能确认发布结果`);
  }
  const publishUrl = platformPublishConfig[platform].publishUrl;
  return {
    status: "submitted",
    externalUrl: page.url() === publishUrl ? undefined : page.url(),
  };
}

export async function fillDescription(
  page: Page,
  platform: PublicationPlatform,
  context: Pick<PublishAdapterContext, "payload">,
) {
  const config = platformPublishConfig[platform];
  await fillFirst(
    page,
    config.descriptionInputs,
    context.payload.description,
    "作品描述输入框",
  );
}

export async function selectBilibiliDeclaration(page: Page) {
  const optionSelectors = [
    "label:has-text('自制')",
    "[role='radio']:has-text('自制')",
    "[role='option']:has-text('自制')",
    "text=自制",
  ];
  const trigger = await waitForAnyVisible(page, [
    "text=请选择符合您视频内容的创作声明",
    "[class*='select']:has-text('请选择符合您视频内容的创作声明')",
    "input[placeholder*='创作声明']",
  ], 1_000);
  if (trigger) {
    try {
      await trigger.click({ timeout: 5_000 });
    } catch (error) {
      if (await hasVisible(page, platformPublishConfig.bilibili.riskControlSignals, 500)) {
        throw new ActionRequiredError("bilibili 在选择创作声明时要求安全验证");
      }
      throw error;
    }
  }
  const option = await requireVisible(page, optionSelectors, "B站自制声明", 3_000);
  try {
    await option.click({ timeout: 5_000 });
  } catch (error) {
    if (await hasVisible(page, platformPublishConfig.bilibili.riskControlSignals, 500)) {
      throw new ActionRequiredError("bilibili 在选择创作声明时要求安全验证");
    }
    throw error;
  }
}

async function fillBilibiliTags(page: Page, context: PublishAdapterContext) {
  const tagInput = await requireVisible(
    page,
    platformPublishConfig.bilibili.tagInputs,
    "B站标签输入框",
  );
  for (const tag of context.payload.tags) {
    await tagInput.fill(tag);
    await tagInput.press("Enter");
  }
}

export async function publishWithPortal(
  page: Page,
  platform: PublicationPlatform,
  context: PublishAdapterContext,
  options: AdapterOptions = {},
): Promise<PublishResult> {
  const config = platformPublishConfig[platform];
  const verificationTimeoutMs = options.verificationTimeoutMs ?? defaultVerificationTimeoutMs();
  const entryTimeoutMs = options.entryTimeoutMs ?? 60_000;
  if (platform === "wechat_channels") {
    await openWechatVideoComposer(page, entryTimeoutMs);
  } else {
    await page.goto(config.publishUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await waitForPortalUploadEntry(page, platform, entryTimeoutMs);
  }
  await dismissConfiguredUploadOverlays(page, platform);

  context.setStatus("uploading");
  const uploadTimeoutMs = options.uploadTimeoutMs ?? 30 * 60 * 1000;
  let rejectUploadFailure: ((error: Error) => void) | undefined;
  const uploadFailure = new Promise<never>((_resolve, reject) => {
    rejectUploadFailure = reject;
  });
  const onResponse = (response: Response) => {
    void bilibiliUploadFailure(response).then((message) => {
      if (message) rejectUploadFailure?.(new ActionRequiredError(`B站上传受限：${message}`));
    });
  };
  if (platform === "bilibili") page.on("response", onResponse);
  try {
    const uploadAndWaitForEditor = (async () => {
      await uploadConfiguredVideo(page, platform, context.payload.videoPath);
      if (platform === "douyin") {
        await waitForDouyinVideoReady(page, uploadTimeoutMs);
      }
      const editor = await waitForAnyVisible(
        page,
        [...config.titleInputs, ...config.descriptionInputs, ...config.submitButtons],
        uploadTimeoutMs,
      );
      if (!editor) throw new Error("视频上传或处理超时");
    })();
    await Promise.race([uploadAndWaitForEditor, uploadFailure]);
  } finally {
    if (platform === "bilibili") page.off("response", onResponse);
  }

  context.setStatus("composing");
  await uploadConfiguredCover(page, platform, context.payload.coverPath);
  let shouldSaveDraft = false;
  try {
    await waitForRiskControlResolution(page, platform, verificationTimeoutMs, "上传封面后");
  } catch (error) {
    if (options.saveDraftOnVerification && error instanceof ActionRequiredError) {
      shouldSaveDraft = true;
    } else {
      throw error;
    }
  }
  if (config.titleInputs.length > 0) {
    const titleInput = await waitForAnyVisible(page, config.titleInputs, 5_000);
    if (titleInput) await titleInput.fill(context.payload.title);
  }
  await fillDescription(page, platform, context);
  if (platform === "bilibili") {
    await fillBilibiliTags(page, context);
    if (!shouldSaveDraft) {
      try {
        await selectBilibiliDeclaration(page);
      } catch (error) {
        if (options.saveDraftOnVerification && error instanceof ActionRequiredError) {
          shouldSaveDraft = true;
        } else {
          throw error;
        }
      }
    }
  }

  if (options.autoSubmit === false) return { status: "composed" };
  if (!shouldSaveDraft) {
    try {
      await waitForRiskControlResolution(page, platform, verificationTimeoutMs, "最终提交前");
    } catch (error) {
      if (options.saveDraftOnVerification && error instanceof ActionRequiredError) {
        shouldSaveDraft = true;
      } else {
        throw error;
      }
    }
  }
  if (shouldSaveDraft) {
    await saveConfiguredDraft(page, platform);
    return { status: "drafted" };
  }

  const submitButton = await requireClickable(
    page,
    config.submitButtons,
    "最终发布按钮",
    options.uploadTimeoutMs ?? 30 * 60 * 1000,
  );
  context.setStatus("submitting");
  await submitButton.click();
  return finalizePortalSubmission(page, platform, {
    successTimeoutMs: options.successTimeoutMs ?? 120_000,
    verificationTimeoutMs,
    saveDraftOnVerification: options.saveDraftOnVerification ?? false,
    expectedTitle: context.payload.title,
  });
}
