import { downloadAnimalCandidate } from "./download-worker";
import { discoverTikTokFeed } from "./discovery/worker";
import { classifyAnimalFeedByConfiguredVision } from "./local-vision";
import { getAnimalCandidate, getAnimalDiscoverySource, importDiscoveredAnimalCandidates, listAnimalCandidates, reviewAnimalCandidate } from "./repository";
import { createPublishingTaskIfAbsent } from "../publishing/repository";
import type { AnimalMediaCandidate } from "./types";
import { PUBLISHING_PLATFORMS } from "../publishing/types";

export type AutomaticPipelineState = {
  status: "idle" | "running" | "stopping" | "stopped" | "failed";
  sourceId?: string; startedAt?: string; stoppedAt?: string;
  viewedCount: number; downloadedCount: number; publishingTaskCount: number;
  currentStep?: string; lastError?: string;
};

type Runtime = { state: AutomaticPipelineState; controller?: AbortController; task?: Promise<void> };
const runtimeKey = Symbol.for("tiktok-automatic-pipeline-runtime");
const globals = globalThis as typeof globalThis & { [runtimeKey]?: Runtime };
const runtime = globals[runtimeKey] ??= { state: { status: "idle", viewedCount: 0, downloadedCount: 0, publishingTaskCount: 0 } };

export function getAutomaticPipelineState() { return { ...runtime.state }; }

function isRealCatCandidate(candidate: AnimalMediaCandidate) {
  const catTerms = new Set(["猫", "猫咪", "小猫", "幼猫", "家猫", "宠物猫", "cat", "kitten"]);
  const blockedFormats = new Set(["动画", "动漫", "卡通", "游戏画面", "影视片段", "图文", "插画", "绘画", "玩偶", "ai生成", "数字人"]);
  const formats = (candidate.formatTags ?? []).map((value) => value.trim().toLowerCase());
  const terms = [candidate.minorCategory, ...(candidate.contentTags ?? [])].filter(Boolean).map((value) => value!.trim().toLowerCase());
  return candidate.majorCategory === "animal_pet"
    && terms.some((value) => catTerms.has(value))
    && formats.some((value) => ["真人实拍", "真实拍摄", "实拍", "真实动物", "live action"].includes(value))
    && ![...terms, ...formats].some((value) => blockedFormats.has(value));
}

function enqueueSingleVideo(candidate: AnimalMediaCandidate) {
  if (!candidate.asset || !isRealCatCandidate(candidate)) return false;
  for (const platform of PUBLISHING_PLATFORMS) {
    createPublishingTaskIfAbsent({
      platform,
      videoPath: candidate.asset.localPath,
      sourceUrl: candidate.sourceUrl,
      title: candidate.chineseTitle ?? candidate.title,
      description: candidate.chineseDescription ?? candidate.chineseTitle ?? candidate.title,
      tags: ["萌宠", "猫", ...(candidate.contentTags ?? [])].slice(0, 10),
    });
  }
  return true;
}

export function startAutomaticPipeline(input: { sourceId: string }) {
  if (["running", "stopping"].includes(runtime.state.status)) throw new Error("自动流程已在运行");
  const source = getAnimalDiscoverySource(input.sourceId);
  if (!source) throw new Error("自动发现来源不存在");
  const controller = new AbortController();
  runtime.controller = controller;
  runtime.state = { status: "running", sourceId: source.id, startedAt: new Date().toISOString(), viewedCount: 0, downloadedCount: 0, publishingTaskCount: 0, currentStep: "正在打开浏览器" };
  runtime.task = (async () => {
    try {
      const processCandidate = async (id: string, title: string) => {
        try {
          runtime.state.currentStep = `正在下载：${title}`;
          const candidate = getAnimalCandidate(id);
          if (!candidate || candidate.asset || !isRealCatCandidate(candidate) || !["discovered_pending", "review_pending", "approved", "failed"].includes(candidate.status)) return;
          if (candidate.status !== "approved") reviewAnimalCandidate(id, "approve");
          const downloaded = await downloadAnimalCandidate(id);
          runtime.state.downloadedCount += 1;
          runtime.state.currentStep = `正在创建单条发布任务：${title}`;
          if (!enqueueSingleVideo(downloaded)) throw new Error("下载结果未通过真实猫发布白名单");
          runtime.state.publishingTaskCount += PUBLISHING_PLATFORMS.length;
        } catch (error) {
          runtime.state.lastError = `素材处理失败，已继续运行：${error instanceof Error ? error.message : String(error)}`;
        }
      };
      const existingCandidates = listAnimalCandidates().filter((candidate) => candidate.discoverySourceId === source.id);
      for (const candidate of existingCandidates.filter((item) => item.status === "downloaded" && item.asset)) {
        if (enqueueSingleVideo(candidate)) runtime.state.publishingTaskCount += PUBLISHING_PLATFORMS.length;
      }
      const failedCandidates = existingCandidates.filter((candidate) => (
        candidate.status === "failed" && !candidate.asset && isRealCatCandidate(candidate)
      ));
      for (const candidate of failedCandidates) {
        if (controller.signal.aborted) break;
        runtime.state.currentStep = `正在重试失败素材：${candidate.title}`;
        await processCandidate(candidate.id, candidate.title);
      }
      await discoverTikTokFeed(source, classifyAnimalFeedByConfiguredVision, {
        continuous: true, signal: controller.signal,
        onClassified: async (items) => {
          runtime.state.viewedCount += 1;
          for (const item of items) {
            const id = importDiscoveredAnimalCandidates(source.id, [item]).candidateIds[0];
            if (id) await processCandidate(id, item.title);
          }
          runtime.state.currentStep = "正在浏览并识别下一条视频";
        },
      });
      runtime.state = { ...runtime.state, status: "stopped", stoppedAt: new Date().toISOString(), currentStep: undefined };
    } catch (error) {
      runtime.state = { ...runtime.state, status: controller.signal.aborted ? "stopped" : "failed", stoppedAt: new Date().toISOString(), currentStep: undefined, lastError: error instanceof Error ? error.message : String(error) };
    } finally { runtime.controller = undefined; runtime.task = undefined; }
  })();
  return getAutomaticPipelineState();
}

export function stopAutomaticPipeline() {
  if (runtime.state.status !== "running") return getAutomaticPipelineState();
  runtime.state = { ...runtime.state, status: "stopping", currentStep: "正在停止浏览器和自动流程" };
  runtime.controller?.abort();
  return getAutomaticPipelineState();
}
