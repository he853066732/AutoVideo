import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { BrowserContext, Page } from "playwright-core";

import {
  claimNextPublication,
  getCandidate,
  getPublication,
  recoverStalePublications,
  requeueFailedPublications,
  updatePublication,
} from "../database";
import { postSubmitFailureStatus } from "../publication-state";
import { createUploadBundle } from "../publishers";
import type { Candidate } from "../types";
import { publishWithPlatformAdapter } from "./adapters";
import { launchPublisherBrowser, resolveBrowserExecutable } from "./browser-session";
import {
  ActionRequiredError,
  LoginRequiredError,
  PublishUncertainError,
} from "./errors";
import { buildPublishPayload } from "./payload";
import { platformPublishConfig } from "./platform-config";

export interface PublisherRunOptions {
  autoSubmit?: boolean;
  saveDraftOnVerification?: boolean;
}

export function publicationGuard(candidate: Candidate, allowDemo: boolean) {
  if (candidate.isDemo && !allowDemo) return "演示内容禁止自动发布";
  return undefined;
}

function artifactDirectory(publicationId: string) {
  const directory = path.join(process.cwd(), "data", "publication-artifacts", publicationId);
  mkdirSync(directory, { recursive: true });
  return directory;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function saveFailureArtifacts(page: Page | undefined, directory: string, error: unknown) {
  writeFileSync(
    path.join(directory, "error.txt"),
    `${new Date().toISOString()}\n${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
    { encoding: "utf8" },
  );
  if (page && !page.isClosed()) {
    try {
      await page.screenshot({ path: path.join(directory, "page.png"), fullPage: true });
      writeFileSync(path.join(directory, "page-url.txt"), `${page.url()}\n`, { encoding: "utf8" });
    } catch {
      // The browser may already be gone; the text error remains available.
    }
  }
}

export function validatePublisherSetup() {
  return {
    browserExecutable: resolveBrowserExecutable(),
    autoSubmit: process.env.PUBLISH_AUTO_SUBMIT !== "0",
    allowDemo: process.env.PUBLISH_ALLOW_DEMO === "1",
    platforms: Object.fromEntries(
      Object.entries(platformPublishConfig).map(([platform, config]) => [platform, config.publishUrl]),
    ),
  };
}

export async function runPublisherOnce(options: PublisherRunOptions = {}) {
  requeueFailedPublications();
  const publication = claimNextPublication();
  if (!publication) return { status: "idle" as const };
  const candidate = getCandidate(publication.candidateId);
  const artifactDir = artifactDirectory(publication.id);
  updatePublication(publication.id, { artifactDir });

  if (!candidate) {
    updatePublication(publication.id, { status: "failed", lastError: "候选内容不存在" });
    return { status: "failed" as const, publicationId: publication.id };
  }
  const guardMessage = publicationGuard(candidate, process.env.PUBLISH_ALLOW_DEMO === "1");
  if (guardMessage) {
    updatePublication(publication.id, { status: "action_required", lastError: guardMessage });
    return { status: "action_required" as const, publicationId: publication.id, message: guardMessage };
  }
  let bundlePath = publication.bundlePath;
  if (!bundlePath) {
    try {
      bundlePath = createUploadBundle(candidate.id);
      updatePublication(publication.id, { bundlePath });
    } catch (error) {
      const message = `无法补建旧发布任务的上传包：${errorMessage(error)}`;
      updatePublication(publication.id, { status: "failed", lastError: message });
      return { status: "failed" as const, publicationId: publication.id, message };
    }
  }

  const payload = buildPublishPayload(candidate, bundlePath, publication.platform);
  for (const requiredPath of [payload.videoPath, payload.coverPath]) {
    if (!existsSync(requiredPath)) {
      const message = `发布文件不存在：${requiredPath}`;
      updatePublication(publication.id, { status: "failed", lastError: message });
      return { status: "failed" as const, publicationId: publication.id, message };
    }
  }

  let page: Page | undefined;
  let browser: BrowserContext | undefined;
  try {
    browser = await launchPublisherBrowser(publication.platform);
    page = browser.pages()[0] ?? await browser.newPage();
    const result = await publishWithPlatformAdapter(
      publication.platform,
      page,
      {
        candidate,
        payload,
        publicationId: publication.id,
        setStatus(status) {
          updatePublication(publication.id, { status });
        },
      },
      {
        autoSubmit: options.autoSubmit ?? process.env.PUBLISH_AUTO_SUBMIT !== "0",
        saveDraftOnVerification: options.saveDraftOnVerification
          ?? process.env.PUBLISH_SAVE_DRAFT_ON_VERIFICATION !== "0",
      },
    );
    if (result.status === "composed") {
      const message = "页面字段已填写；当前为不提交模式";
      updatePublication(publication.id, { status: "action_required", lastError: message });
      return { status: "action_required" as const, publicationId: publication.id, message };
    }
    if (result.status === "drafted") {
      const message = "平台要求安全验证，内容已保存为草稿；请手动完成最终发布";
      updatePublication(publication.id, { status: "action_required", lastError: message });
      return { status: "action_required" as const, publicationId: publication.id, message };
    }
    updatePublication(publication.id, {
      status: "submitted",
      externalUrl: result.externalUrl,
      lastError: "",
    });
    return { status: "submitted" as const, publicationId: publication.id };
  } catch (error) {
    await saveFailureArtifacts(page, artifactDir, error);
    const current = getPublication(publication.id) ?? publication;
    const status = error instanceof LoginRequiredError
      ? "awaiting_login"
      : error instanceof ActionRequiredError || error instanceof PublishUncertainError
        ? "action_required"
        : postSubmitFailureStatus(current.status);
    updatePublication(publication.id, { status, lastError: errorMessage(error) });
    return { status, publicationId: publication.id, message: errorMessage(error) };
  } finally {
    await browser?.close();
  }
}

export async function runPublisherWorker() {
  recoverStalePublications();
  const interval = Number(process.env.PUBLISH_POLL_INTERVAL_MS ?? 30_000);
  console.log(`浏览器发布 worker 已启动，每 ${interval}ms 检查一次任务。`);
  for (;;) {
    try {
      const result = await runPublisherOnce();
      if (result.status !== "idle") console.log(`[${new Date().toISOString()}]`, result);
    } catch (error) {
      console.error(`[${new Date().toISOString()}] 发布 worker 单轮失败`, error);
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}
