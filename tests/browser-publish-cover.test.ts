import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import type { Page, Response } from "playwright-core";

import { publishWithPortal } from "../lib/browser-publish/adapters/shared";
import { platformPublishConfig } from "../lib/browser-publish/platform-config";
import type { PublishAdapterContext } from "../lib/browser-publish/types";
import type { Candidate } from "../lib/types";

function coverPage(options: { inputInitiallyReady: boolean }) {
  const config = platformPublishConfig.douyin;
  const actions: string[] = [];
  let inputReady = options.inputInitiallyReady;
  const page = {
    locator(selector: string) {
      const locator = {
        first: () => locator,
        count: async () => config.coverInputs.includes(selector) && inputReady ? 1 : 0,
        setInputFiles: async (filePath: string) => actions.push(`cover:${filePath}`),
        waitFor: async () => {
          if (!config.coverTriggers.includes(selector)) throw new Error("not visible");
        },
        click: async () => {
          if (config.coverTriggers.includes(selector)) {
            actions.push("trigger");
            inputReady = true;
          }
        },
      };
      return locator;
    },
  } as unknown as Page;
  return { page, actions };
}

test("封面上传可直接写入平台图片文件控件", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    uploadConfiguredCover?: (page: Page, platform: "douyin", coverPath: string) => Promise<void>;
  };
  assert.equal(typeof shared.uploadConfiguredCover, "function");
  const { page, actions } = coverPage({ inputInitiallyReady: true });
  await shared.uploadConfiguredCover!(page, "douyin", "D:\\cover.png");
  assert.deepEqual(actions, ["cover:D:\\cover.png"]);
});

test("封面控件尚未出现时先打开封面编辑入口再上传", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    uploadConfiguredCover?: (page: Page, platform: "douyin", coverPath: string) => Promise<void>;
  };
  assert.equal(typeof shared.uploadConfiguredCover, "function");
  const { page, actions } = coverPage({ inputInitiallyReady: false });
  await shared.uploadConfiguredCover!(page, "douyin", "D:\\cover.png");
  assert.deepEqual(actions, ["trigger", "cover:D:\\cover.png"]);
});

test("抖音封面上传后点击新版保存按钮", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    uploadConfiguredCover?: (page: Page, platform: "douyin", coverPath: string) => Promise<void>;
  };
  assert.equal(typeof shared.uploadConfiguredCover, "function");
  const config = platformPublishConfig.douyin;
  const actions: string[] = [];
  let coverReady = false;
  const page = {
    waitForTimeout: async () => undefined,
    locator(selector: string) {
      const isCoverInput = selector === config.coverInputs[0];
      const isSave = selector.includes("保存");
      const locator = {
        first: () => locator,
        count: async () => isCoverInput ? 1 : 0,
        setInputFiles: async (filePath: string) => {
          actions.push(`cover:${filePath}`);
          coverReady = true;
        },
        waitFor: async () => {
          if (!isSave || !coverReady) throw new Error("not visible");
        },
        click: async () => actions.push("save"),
      };
      return locator;
    },
  } as unknown as Page;

  await shared.uploadConfiguredCover!(page, "douyin", "D:\\cover.png");
  assert.deepEqual(actions, ["cover:D:\\cover.png", "save"]);
});

test("投稿页延迟跳转登录页时停止上传并要求重新登录", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    waitForPortalUploadEntry?: (
      page: Page,
      platform: "wechat_channels",
      timeoutMs: number,
    ) => Promise<void>;
  };
  assert.equal(typeof shared.waitForPortalUploadEntry, "function");
  let currentUrl = platformPublishConfig.wechat_channels.publishUrl;
  const page = {
    url: () => currentUrl,
    waitForTimeout: async () => {
      currentUrl = "https://channels.weixin.qq.com/login.html";
    },
    locator() {
      const locator = {
        first: () => locator,
        count: async () => 0,
        waitFor: async () => {
          throw new Error("not visible");
        },
      };
      return locator;
    },
  } as unknown as Page;

  await assert.rejects(
    shared.waitForPortalUploadEntry!(page, "wechat_channels", 100),
    (error: Error) => error.name === "LoginRequiredError" && /尚未登录/.test(error.message),
  );
});

test("视频上传优先点击可见入口并使用原生文件选择器", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    uploadConfiguredVideo?: (
      page: Page,
      platform: "douyin",
      videoPath: string,
    ) => Promise<void>;
  };
  assert.equal(typeof shared.uploadConfiguredVideo, "function");
  const config = platformPublishConfig.douyin;
  const actions: string[] = [];
  const chooser = { setFiles: async (filePath: string) => actions.push(`file:${filePath}`) };
  const page = {
    waitForEvent: async () => chooser,
    locator(selector: string) {
      const locator = {
        first: () => locator,
        count: async () => config.uploadInputs.includes(selector) ? 1 : 0,
        waitFor: async () => {
          if (!config.uploadTriggers.includes(selector)) throw new Error("not visible");
        },
        click: async () => actions.push("trigger"),
        setInputFiles: async (filePath: string) => actions.push(`input:${filePath}`),
      };
      return locator;
    },
  } as unknown as Page;

  await shared.uploadConfiguredVideo!(page, "douyin", "D:\\video.mp4");
  assert.deepEqual(actions, ["trigger", "file:D:\\video.mp4"]);
});

test("没有可见上传入口时仍可写入隐藏视频文件控件", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    uploadConfiguredVideo?: (
      page: Page,
      platform: "bilibili",
      videoPath: string,
    ) => Promise<void>;
  };
  assert.equal(typeof shared.uploadConfiguredVideo, "function");
  const config = platformPublishConfig.bilibili;
  const actions: string[] = [];
  const page = {
    waitForEvent: async () => {
      throw new Error("no chooser");
    },
    locator(selector: string) {
      const locator = {
        first: () => locator,
        count: async () => config.uploadInputs.includes(selector) ? 1 : 0,
        waitFor: async () => {
          throw new Error("not visible");
        },
        setInputFiles: async (filePath: string) => actions.push(`input:${filePath}`),
      };
      return locator;
    },
  } as unknown as Page;

  await shared.uploadConfiguredVideo!(page, "bilibili", "D:\\video.mp4");
  assert.deepEqual(actions, ["input:D:\\video.mp4"]);
});

test("B站预上传限流会返回平台原始提示", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    bilibiliUploadFailure?: (response: Response) => Promise<string | undefined>;
  };
  assert.equal(typeof shared.bilibiliUploadFailure, "function");
  const response = {
    url: () => "https://member.bilibili.com/preupload?name=video.mp4",
    status: () => 406,
    json: async () => ({
      code: 601,
      message: "您上传视频过快，请您稍作休息后再继续",
    }),
  } as unknown as Response;

  assert.equal(
    await shared.bilibiliUploadFailure!(response),
    "您上传视频过快，请您稍作休息后再继续",
  );
});

test("B站上传前会关闭遮挡投稿区的首次使用引导", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    dismissConfiguredUploadOverlays?: (
      page: Page,
      platform: "bilibili",
    ) => Promise<boolean>;
  };
  assert.equal(typeof shared.dismissConfiguredUploadOverlays, "function");
  const actions: string[] = [];
  const page = {
    waitForTimeout: async () => undefined,
    locator(selector: string) {
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!selector.includes("知道了")) throw new Error("not visible");
        },
        click: async () => actions.push(selector),
      };
      return locator;
    },
  } as unknown as Page;

  assert.equal(await shared.dismissConfiguredUploadOverlays!(page, "bilibili"), true);
  assert.equal(actions.length, 1);
  assert.match(actions[0], /知道了/);
});

test("B站新版创作声明下拉框会自动选择自制", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    selectBilibiliDeclaration?: (page: Page) => Promise<void>;
  };
  assert.equal(typeof shared.selectBilibiliDeclaration, "function");
  const actions: string[] = [];
  let opened = false;
  const page = {
    waitForTimeout: async () => undefined,
    locator(selector: string) {
      const isTrigger = selector.includes("请选择符合您视频内容的创作声明");
      const isSelfMade = selector.includes("自制");
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!isTrigger && !(isSelfMade && opened)) throw new Error("not visible");
        },
        click: async () => {
          actions.push(isTrigger ? "trigger" : "self-made");
          if (isTrigger) opened = true;
        },
      };
      return locator;
    },
  } as unknown as Page;

  await shared.selectBilibiliDeclaration!(page);
  assert.deepEqual(actions, ["trigger", "self-made"]);
});

test("B站创作声明点击被极验遮挡时转为安全验证错误", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    selectBilibiliDeclaration?: (page: Page) => Promise<void>;
  };
  assert.equal(typeof shared.selectBilibiliDeclaration, "function");
  const riskSignals = new Set(platformPublishConfig.bilibili.riskControlSignals);
  const page = {
    locator(selector: string) {
      const isTrigger = selector.includes("请选择符合您视频内容的创作声明");
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!isTrigger && !riskSignals.has(selector)) throw new Error("not visible");
        },
        click: async () => {
          throw new Error("geetest overlay intercepts pointer events");
        },
      };
      return locator;
    },
  } as unknown as Page;

  await assert.rejects(
    shared.selectBilibiliDeclaration!(page),
    (error: Error) => error.name === "ActionRequiredError" && /安全验证/.test(error.message),
  );
});

test("可见发布浏览器等待人工完成平台验证后继续", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    waitForRiskControlResolution?: (
      page: Page,
      platform: "bilibili",
      timeoutMs: number,
      stage: string,
    ) => Promise<void>;
  };
  assert.equal(typeof shared.waitForRiskControlResolution, "function");
  let riskVisible = true;
  const riskSignals = new Set(platformPublishConfig.bilibili.riskControlSignals);
  const page = {
    waitForTimeout: async () => {
      riskVisible = false;
    },
    locator(selector: string) {
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!riskSignals.has(selector) || !riskVisible) throw new Error("not visible");
        },
      };
      return locator;
    },
  } as unknown as Page;

  await shared.waitForRiskControlResolution!(page, "bilibili", 1_000, "上传封面后");
  assert.equal(riskVisible, false);
});

test("平台验证等待被关闭时立即进入人工处理", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    waitForRiskControlResolution?: (
      page: Page,
      platform: "bilibili",
      timeoutMs: number,
      stage: string,
    ) => Promise<void>;
  };
  assert.equal(typeof shared.waitForRiskControlResolution, "function");
  const riskSignals = new Set(platformPublishConfig.bilibili.riskControlSignals);
  const page = {
    locator(selector: string) {
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!riskSignals.has(selector)) throw new Error("not visible");
        },
      };
      return locator;
    },
  } as unknown as Page;

  await assert.rejects(
    shared.waitForRiskControlResolution!(page, "bilibili", 0, "上传封面后"),
    (error: Error) => error.name === "ActionRequiredError" && /安全验证/.test(error.message),
  );
});

test("B站极验新版遮罩会被识别为安全验证", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    waitForRiskControlResolution?: (
      page: Page,
      platform: "bilibili",
      timeoutMs: number,
      stage: string,
    ) => Promise<void>;
  };
  assert.equal(typeof shared.waitForRiskControlResolution, "function");
  const page = {
    locator(selector: string) {
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!selector.includes("geetest_captcha")) throw new Error("not visible");
        },
      };
      return locator;
    },
  } as unknown as Page;

  await assert.rejects(
    shared.waitForRiskControlResolution!(page, "bilibili", 0, "上传封面后"),
    (error: Error) => error.name === "ActionRequiredError" && /安全验证/.test(error.message),
  );
});

test("验证码遮罩拦截鼠标时仍可触发平台保存草稿", async () => {
  const shared = await import("../lib/browser-publish/adapters/shared") as unknown as {
    saveConfiguredDraft?: (page: Page, platform: "bilibili") => Promise<void>;
  };
  assert.equal(typeof shared.saveConfiguredDraft, "function");
  const actions: string[] = [];
  let draftSaved = false;
  const draftButtons = new Set(platformPublishConfig.bilibili.draftButtons);
  const page = {
    waitForTimeout: async () => undefined,
    url: () => draftSaved
      ? "https://member.bilibili.com/platform/upload-manager/article?group=draft"
      : platformPublishConfig.bilibili.publishUrl,
    locator(selector: string) {
      const isDraft = draftButtons.has(selector);
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!isDraft) throw new Error("not visible");
        },
        click: async () => {
          throw new Error("geetest overlay intercepts pointer events");
        },
        evaluate: async () => {
          actions.push("draft");
          draftSaved = true;
        },
      };
      return locator;
    },
  } as unknown as Page;

  await shared.saveConfiguredDraft!(page, "bilibili");
  assert.deepEqual(actions, ["draft"]);
});

test("浏览器发布在填写标题前上传对应封面", async () => {
  const config = platformPublishConfig.douyin;
  assert.ok(Array.isArray(config.coverInputs));
  const actions: string[] = [];
  const visibleSelectors = new Set([
    config.uploadInputs[0],
    config.titleInputs[0],
    config.descriptionInputs[0],
  ]);
  const page = {
    goto: async () => undefined,
    url: () => config.publishUrl,
    waitForTimeout: async (timeoutMs: number) => new Promise(
      (resolve) => setTimeout(resolve, Math.min(timeoutMs, 100)),
    ),
    evaluate: async () => ({ started: true, ready: true }),
    locator(selector: string) {
      const locator = {
        first: () => locator,
        waitFor: async () => {
          if (!visibleSelectors.has(selector)) throw new Error("not visible");
        },
        count: async () => (
          selector === config.uploadInputs[0] || selector === config.coverInputs[0] ? 1 : 0
        ),
        setInputFiles: async (filePath: string) => actions.push(
          selector === config.coverInputs[0] ? `cover:${filePath}` : `video:${filePath}`,
        ),
        fill: async () => actions.push(selector === config.titleInputs[0] ? "title" : "description"),
      };
      return locator;
    },
  } as unknown as Page;
  const candidate = {
    id: "publish-cover",
    platform: "ptt",
    externalId: "publish-cover",
    topic: "general",
    authorName: "tester",
    sourceUrl: "https://www.ptt.cc/publish-cover",
    title: "測試封面",
    originalText: "原文",
    translatedText: "原文",
    sourceLanguage: "zh-Hant",
    publishedAt: "2026-08-16T00:00:00.000Z",
    score: 80,
    riskLevel: "low",
    riskReasons: [],
    metrics: {},
    replies: [],
    status: "rendered",
    createdAt: "2026-08-16T00:00:00.000Z",
    updatedAt: "2026-08-16T00:00:00.000Z",
  } satisfies Candidate;
  const context = {
    candidate,
    publicationId: "publication-cover",
    payload: {
      candidateId: candidate.id,
      platform: "douyin",
      title: "測試封面",
      description: "描述",
      tags: [],
      videoPath: path.join("D:\\bundle", "video-vertical.mp4"),
      coverPath: path.join("D:\\bundle", "cover-vertical.png"),
      sourceUrl: candidate.sourceUrl,
      declaration: "secondary_creation",
    },
    setStatus: () => undefined,
  } satisfies PublishAdapterContext;

  await publishWithPortal(page, "douyin", context, { autoSubmit: false, uploadTimeoutMs: 1_000 });

  assert.deepEqual(actions.slice(0, 3), [
    `video:${context.payload.videoPath}`,
    `cover:${context.payload.coverPath}`,
    "title",
  ]);
});
