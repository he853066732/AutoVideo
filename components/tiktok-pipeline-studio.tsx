/* eslint-disable @next/next/no-img-element -- evidence frames may be local files or signed TikTok URLs */
"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import type { AnimalDashboardSnapshot, AnimalMediaCandidate } from "../lib/animal-video/types";

const EMPTY: AnimalDashboardSnapshot = {
  candidates: [], projects: [], discoverySources: [], discoveryRuns: [],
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

function stage(candidate: AnimalMediaCandidate) {
  if (candidate.status === "downloaded") return "已入素材库";
  if (candidate.status === "approved") return "待下载";
  if (candidate.status === "downloading") return "下载中";
  if (candidate.status === "rejected") return "已排除";
  if (candidate.status === "failed" || candidate.status === "download_action_required") return "需处理";
  return "视觉命中";
}

export function TikTokPipelineStudio() {
  const [data, setData] = useState(EMPTY);
  const [message, setMessage] = useState("正在读取本地素材库…");
  const [minimumPopularity, setMinimumPopularity] = useState(0);
  const [maxResults, setMaxResults] = useState(10);
  const [targetCount, setTargetCount] = useState(3);
  const [clipSeconds, setClipSeconds] = useState(8);
  const [rightsNotes, setRightsNotes] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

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
      setMessage("流水线就绪");
    }).catch((error) => {
      if (active) setMessage(String(error));
    });
    return () => { active = false; };
  }, []);

  const source = useMemo(() => data.discoverySources.find((item) => (
    item.platform === "tiktok" && item.kind === "recommendation"
  )), [data.discoverySources]);
  const tiktokCandidates = data.candidates.filter((item) => item.sourcePlatform === "tiktok");
  const downloaded = tiktokCandidates.filter((item) => item.status === "downloaded");

  const execute = (label: string, action: () => Promise<unknown>) => startTransition(async () => {
    setMessage(`${label}…`);
    try { await action(); await refresh(); setMessage(`${label}完成`); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  });

  const ensureSource = async () => {
    if (source) return source;
    const result = await jsonRequest<{ source: { id: string } }>("/api/animal-discovery-sources", {
      method: "POST",
      body: JSON.stringify({ platform: "tiktok", kind: "recommendation", queryOrUrl: "for-you", intervalMinutes: 60, maxResults, minimumPopularity }),
    });
    return result.source;
  };

  const scan = () => execute("浏览、识别并分类入库", async () => {
    const activeSource = await ensureSource();
    await jsonRequest(`/api/animal-discovery-sources/${activeSource.id}/run`, { method: "POST" });
  });

  const confirmAndDownload = (candidate: AnimalMediaCandidate) => execute("确认授权并下载入库", async () => {
    const rightsNote = rightsNotes[candidate.id]?.trim();
    if (!rightsNote) throw new Error("请先填写该素材的授权或许可说明");
    await jsonRequest(`/api/animal-videos/${candidate.id}/rights`, { method: "POST", body: JSON.stringify({ rightsBasis: "authorized", rightsNote }) });
    await jsonRequest(`/api/animal-videos/${candidate.id}/review`, { method: "POST", body: JSON.stringify({ action: "approve" }) });
    await jsonRequest(`/api/animal-videos/${candidate.id}/download`, { method: "POST" });
  });

  const compile = () => execute("自动剪辑", async () => {
    await jsonRequest("/api/animal-compilations", {
      method: "POST",
      body: JSON.stringify({ targetCount, clipDurationSeconds: clipSeconds }),
    });
  });

  return <main className="pipeline-shell">
    <header className="pipeline-hero">
      <div><span className="eyebrow">TIKTOK VISION PIPELINE</span><h1>浏览、识别、入库、成片。</h1><p>项目现在只暴露这一条生产链路。图像模型按三帧证据识别并分类，命中素材进入候选库；确认使用权后下载，素材库达到数量即可自动剪辑横竖双版。</p></div>
      <div className="pipeline-status"><i className={pending ? "working" : ""} />{message}</div>
    </header>

    <section className="pipeline-steps">
      <article><b>01</b><h2>TikTok 自动浏览</h2><p>复用本机登录会话读取推荐流，不绕过登录与安全验证。</p><div className="field-row"><label>最低点赞<input type="number" min="0" value={minimumPopularity} onChange={(event) => setMinimumPopularity(Number(event.target.value))} /></label><label>本轮数量<input type="number" min="1" max="20" value={maxResults} onChange={(event) => setMaxResults(Number(event.target.value))} /></label></div><div className="button-row"><button className="ghost-button" disabled={pending} onClick={() => execute("打开 TikTok 登录浏览器", () => jsonRequest("/api/animal-discovery-login", { method: "POST", body: JSON.stringify({ platform: "tiktok" }) }))}>打开登录浏览器</button><button className="primary-button" disabled={pending} onClick={scan}>运行识别</button></div></article>
      <article><b>02</b><h2>视觉分类入库</h2><p>已识别 {tiktokCandidates.length} 条，已下载入库 {downloaded.length} 条。</p><div className="label-cloud">{[...new Set(tiktokCandidates.flatMap((item) => item.visualLabels ?? []))].slice(0, 12).map((label) => <span key={label}>{label}</span>)}</div></article>
      <article><b>03</b><h2>库内自动剪辑</h2><p>从已下载素材中自动选择片段，总时长不超过 60 秒。</p><div className="field-row"><label>素材条数<input type="number" min="1" max="5" value={targetCount} onChange={(event) => setTargetCount(Number(event.target.value))} /></label><label>每段秒数<input type="number" min="1" max="60" value={clipSeconds} onChange={(event) => setClipSeconds(Number(event.target.value))} /></label></div><button className="primary-button wide" disabled={pending} onClick={compile}>生成横竖双版</button></article>
    </section>

    <section className="pipeline-library"><div className="panel-heading"><div><span className="eyebrow">CLASSIFIED LIBRARY</span><h2>分类素材库</h2></div><span>{tiktokCandidates.length} 条记录</span></div><div className="pipeline-grid">{tiktokCandidates.map((candidate) => <article className="pipeline-card" key={candidate.id}>{candidate.thumbnailUrl ? <><img src={candidate.thumbnailUrl} alt="" /></> : <div className="thumbnail-empty">3 帧证据</div>}<div><span className="status">{stage(candidate)}</span><h3>{candidate.title}</h3><p>{candidate.creatorHandle ?? candidate.creatorName} · 视觉分 {candidate.discoveryScore ?? 0}</p><div className="label-cloud">{candidate.visualLabels?.map((label) => <span key={label}>{label}</span>)}</div><a href={candidate.sourceUrl} target="_blank" rel="noreferrer">查看 TikTok 原视频</a>{["discovered_pending", "review_pending", "rejected", "failed"].includes(candidate.status) && <div className="rights-box"><input placeholder="授权或许可说明" value={rightsNotes[candidate.id] ?? ""} onChange={(event) => setRightsNotes((current) => ({ ...current, [candidate.id]: event.target.value }))} /><button disabled={pending} onClick={() => confirmAndDownload(candidate)}>确认并下载</button></div>}</div></article>)}</div></section>

    <section className="pipeline-library"><div className="panel-heading"><div><span className="eyebrow">OUTPUTS</span><h2>自动剪辑产物</h2></div></div><div className="output-grid">{data.projects.map((project) => <article key={project.id}><span className="status">{project.status}</span><h3>{project.title}</h3><p>{project.items.length} 个片段</p><div className="button-row">{project.landscapeVideoPath && <a href={project.landscapeVideoPath}>横版成片</a>}{project.portraitVideoPath && <a href={project.portraitVideoPath}>竖版成片</a>}</div>{project.lastError && <small>{project.lastError}</small>}</article>)}</div></section>
  </main>;
}
