"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import type { AnimalDashboardSnapshot } from "../lib/animal-video/types";
import { BrowseLogPanel } from "./browse-log-panel";

const EMPTY: AnimalDashboardSnapshot = {
  candidates: [], projects: [], discoverySources: [], discoveryRuns: [],
};

type AutomaticPipelineState = {
  status: "idle" | "running" | "stopping" | "stopped" | "failed";
  viewedCount: number; downloadedCount: number; publishingTaskCount: number;
  currentStep?: string; lastError?: string;
};

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const payload = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `请求失败：${response.status}`);
  return payload;
}

export function TikTokPipelineStudio() {
  const [data, setData] = useState(EMPTY);
  const [message, setMessage] = useState("正在读取本地素材库…");
  const [minimumPopularity, setMinimumPopularity] = useState(0);
  const [maxResults, setMaxResults] = useState(10);
  const [autoLikeCategories, setAutoLikeCategories] = useState("");
  const [pending, startTransition] = useTransition();
  const [pipeline, setPipeline] = useState<AutomaticPipelineState>({ status: "idle", viewedCount: 0, downloadedCount: 0, publishingTaskCount: 0 });

  const refresh = async () => {
    const snapshot = await jsonRequest<AnimalDashboardSnapshot>("/api/animal-videos");
    setData(snapshot);
    return snapshot;
  };

  useEffect(() => {
    let active = true;
    jsonRequest<AnimalDashboardSnapshot>("/api/animal-videos").then((snapshot) => {
      if (!active) return;
      setData(snapshot);
      const saved = snapshot.discoverySources.find((item) => item.platform === "tiktok" && item.kind === "recommendation");
      if (saved) {
        setMinimumPopularity(saved.minimumPopularity);
        setMaxResults(saved.maxResults);
        setAutoLikeCategories(saved.autoLikeCategories.join("，"));
      }
      setMessage("流水线就绪");
    }).catch((error) => {
      if (active) setMessage(String(error));
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const result = await jsonRequest<{ pipeline: AutomaticPipelineState }>("/api/animal-automatic-pipeline");
        if (!active) return;
        setPipeline(result.pipeline);
        if (result.pipeline.status === "running" || result.pipeline.status === "stopping") {
          setMessage(result.pipeline.currentStep ?? "自动流程运行中");
          await refresh();
        } else if (result.pipeline.status === "failed") setMessage(result.pipeline.lastError ?? "自动流程失败");
      } catch { /* 首屏请求会显示具体错误，轮询失败不覆盖它。 */ }
    };
    void poll();
    const timer = window.setInterval(poll, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const source = useMemo(() => data.discoverySources.find((item) => (
    item.platform === "tiktok" && item.kind === "recommendation"
  )), [data.discoverySources]);
  const tiktokCandidates = data.candidates.filter((item) => item.sourcePlatform === "tiktok");
  const downloaded = tiktokCandidates.filter((item) => item.status === "downloaded");

  const execute = (label: string, action: () => Promise<unknown>) => startTransition(async () => {
    setMessage(`${label}…`);
    try { await action(); await refresh(); setMessage(`${label}完成`); }
    catch (error) { await refresh().catch(() => undefined); setMessage(error instanceof Error ? error.message : String(error)); }
  });

  const ensureSource = async () => {
    const result = await jsonRequest<{ source: { id: string } }>("/api/animal-discovery-sources", {
      method: source ? "PATCH" : "POST",
      body: JSON.stringify({ id: source?.id, platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: source?.intervalMinutes ?? 60, maxResults, minimumPopularity,
        autoLikeCategories: autoLikeCategories.split(/[,，、\n]/).map((item) => item.trim()).filter(Boolean) }),
    });
    return result.source;
  };

  const startPipeline = () => execute("启动自动流程", async () => {
    const activeSource = await ensureSource();
    const result = await jsonRequest<{ pipeline: AutomaticPipelineState }>("/api/animal-automatic-pipeline", { method: "POST", body: JSON.stringify({ sourceId: activeSource.id }) });
    setPipeline(result.pipeline);
  });

  const stopPipeline = () => execute("停止自动流程", async () => {
    const result = await jsonRequest<{ pipeline: AutomaticPipelineState }>("/api/animal-automatic-pipeline", { method: "DELETE" });
    setPipeline(result.pipeline);
  });

  return <main className="pipeline-shell">
    <header className="pipeline-hero">
      <div><span className="eyebrow">TIKTOK VISION PIPELINE</span><h1>真实猫视频，单条自动发布。</h1><p>持续处理推荐流，只保留“动物萌宠 / 猫 / 真人实拍”的视频，自动排除动画、游戏、影视片段和图文；每条下载成功后直接进入发布队列。</p></div>
      <div className="pipeline-status"><i className={pipeline.status === "running" || pending ? "working" : ""} />{message}</div>
    </header>

    <section className="pipeline-steps">
      <article><b>01</b><h2>自动浏览</h2><p>持续复用本机 TikTok 会话浏览推荐流，没有轮次和数量上限。</p><div className="field-row"><label>最低点赞<input disabled={pipeline.status === "running"} type="number" min="0" value={minimumPopularity} onChange={(event) => setMinimumPopularity(Number(event.target.value))} /></label></div><div className="button-row">{pipeline.status === "running" || pipeline.status === "stopping" ? <button className="primary-button" disabled={pending || pipeline.status === "stopping"} onClick={stopPipeline}>停止自动流程</button> : <button className="primary-button" disabled={pending} onClick={startPipeline}>自动浏览 · 过滤真实猫 · 单条发布</button>}</div></article>
      <article><b>02</b><h2>实时识别下载</h2><p>本次运行已识别 {pipeline.viewedCount} 条，已自动下载 {pipeline.downloadedCount} 条。素材库累计 {downloaded.length} 条。</p><div className="label-cloud">{[...new Set(tiktokCandidates.flatMap((item) => item.visualLabels ?? []))].slice(0, 12).map((label) => <span key={label}>{label}</span>)}</div></article>
      <article><b>03</b><h2>多平台单条发布</h2><p>不再制作合辑；每条真实猫视频下载完成后即创建 B站、抖音、小红书和微信视频号发布任务。本次已入队 {pipeline.publishingTaskCount} 条。</p><span className="status">{pipeline.status === "running" ? "持续运行中" : "等待启动"}</span></article>
    </section>

    <section className="pipeline-library pipeline-settings">
      <h2>按分类自动点赞</h2>
      <p>命中任意一个分类或标签就点赞，留空关闭。仅处理通过最低点赞筛选和视觉风险过滤的视频；已赞视频不会重复点击。</p>
      <div className="field-row"><label>分类（用逗号分隔）<input disabled={pending} value={autoLikeCategories} placeholder="例如：动物，猫，自然，动画" onChange={(event) => setAutoLikeCategories(event.target.value)} /></label></div>
      <p>可填写：动物、人物、自然、食物、交通工具、室内、动画，或识别结果中的小类和标签。按完整名称匹配，不做模糊匹配。</p>
      <button className="ghost-button" disabled={pending} onClick={() => execute("保存配置", ensureSource)}>保存配置</button>
    </section>

    <BrowseLogPanel />
  </main>;
}
