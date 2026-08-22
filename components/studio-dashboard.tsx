"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Image from "next/image";

import { topicDisplayName } from "../lib/topic";
import type { Candidate, CandidateStatus, DashboardSnapshot, EmailDeliveryStatus } from "../lib/types";
import { AnimalVideoStudio } from "./animal-video-studio";

const statusCopy: Record<CandidateStatus, string> = {
  review_pending: "待审核",
  approved: "已通过",
  rendering: "生成中",
  rendered: "待发邮箱",
  email_queued: "待发邮件",
  emailing: "邮件发送中",
  emailed: "已发邮箱",
  publishing: "发布中",
  rejected: "已忽略",
  published: "已发布",
};

const emailStatusCopy: Record<EmailDeliveryStatus, string> = {
  queued: "等待发送",
  sending: "正在发送",
  sent: "发送成功",
  failed: "发送失败",
};

function formatTime(value?: string) {
  if (!value) return "尚未扫描";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function metricText(candidate: Candidate) {
  const metrics = candidate.metrics;
  if (candidate.platform === "ptt") {
    return `论坛热度 ${metrics.forumHeat ?? metrics.pushes ?? 0} · 评论 ${metrics.replies ?? candidate.replies.length} · ${metrics.uniqueCommenters ?? 0} 人`;
  }
  return `${(metrics.likes ?? 0).toLocaleString("zh-CN")} 赞 · ${(metrics.reposts ?? 0).toLocaleString("zh-CN")} 转发`;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `请求失败：${response.status}`);
  return payload;
}

export function StudioDashboard({ initialData }: { initialData: DashboardSnapshot }) {
  const [data, setData] = useState(initialData);
  const [workspace, setWorkspace] = useState<"production" | "publishing">("production");
  const [selectedId, setSelectedId] = useState(initialData.candidates[0]?.id ?? "");
  const [tab, setTab] = useState<"all" | "pending" | "ready" | "published">("all");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("邮件投递已接管自动流程；配置授权码后会发送到 853066732@qq.com。");
  const [isPending, startTransition] = useTransition();

  const refresh = async () => {
    const snapshot = await requestJson<DashboardSnapshot>("/api/dashboard", { cache: "no-store" });
    setData(snapshot);
    if (!snapshot.candidates.some((item) => item.id === selectedId)) {
      setSelectedId(snapshot.candidates[0]?.id ?? "");
    }
  };

  useEffect(() => {
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const snapshot = await requestJson<DashboardSnapshot>("/api/dashboard", { cache: "no-store" });
        if (active) setData(snapshot);
      } catch {
        // Keep the last usable snapshot; foreground actions still surface errors.
      }
    }, 5_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const filtered = useMemo(() => {
    return data.candidates.filter((candidate) => {
      const matchesTab =
        tab === "all" ||
        (tab === "pending" && candidate.status === "review_pending") ||
        (tab === "ready" && ["approved", "rendering", "rendered"].includes(candidate.status)) ||
        (tab === "published" && ["email_queued", "emailing", "emailed"].includes(candidate.status));
      const haystack = `${candidate.title} ${candidate.originalText} ${candidate.translatedText} ${candidate.board ?? ""}`.toLowerCase();
      return matchesTab && haystack.includes(query.trim().toLowerCase());
    });
  }, [data.candidates, query, tab]);

  const selected = data.candidates.find((item) => item.id === selectedId) ?? filtered[0];

  const execute = (label: string, work: () => Promise<void>) => {
    startTransition(async () => {
      try {
        setNotice(`${label}处理中…`);
        await work();
        await refresh();
        setNotice(`${label}完成。`);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : `${label}失败`);
      }
    });
  };

  const scan = () =>
    execute("热点扫描", async () => {
      const payload = await requestJson<{
        result: { discovered: number; inserted: number; blocked: number; errors: string[] };
      }>("/api/pipeline/scan", { method: "POST", body: JSON.stringify({ sources: ["ptt"] }) });
      const extra = payload.result.errors.length ? ` ${payload.result.errors.join("；")}` : "";
      setNotice(`发现 ${payload.result.discovered} 条，新增 ${payload.result.inserted} 条，拦截 ${payload.result.blocked} 条。${extra}`);
    });

  const review = (candidate: Candidate, action: "approve" | "reject") =>
    execute(action === "approve" ? "审核通过" : "忽略候选", async () => {
      await requestJson(`/api/posts/${candidate.id}/review`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
    });

  const render = (candidate: Candidate) =>
    execute("生成视频", async () => {
      await requestJson(`/api/posts/${candidate.id}/render`, { method: "POST" });
    });

  const sendEmail = (candidate: Candidate) =>
    execute("发送到邮箱", async () => {
      await requestJson(`/api/posts/${candidate.id}/email`, { method: "POST" });
    });

  return (
    <main className="studio-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <span className="brand-mark">拾</span>
          <div><strong>拾光台</strong><small>HOTSPOT STUDIO</small></div>
        </div>
        <nav className="workspace-switch" aria-label="工作台区域">
          <button className={workspace === "production" ? "active" : ""} onClick={() => setWorkspace("production")}>制作中心</button>
          <button className={workspace === "publishing" ? "active" : ""} onClick={() => setWorkspace("publishing")}>发布中心</button>
        </nav>
        <div className="topbar-status">
          <span className={`mode-dot ${data.mode}`} />
          {data.mode === "live" ? "实时模式" : "演示模式"}
          <span className="divider" />
          上次扫描 {formatTime(data.lastScanAt)}
        </div>
      </header>

      {workspace === "production" ? (
        <>
      <section className="command-deck">
        <div className="command-copy">
          <span className="section-kicker">全站热门看板 / PTT</span>
          <h1>把全站值得搬运的热点，<br />先筛干净，再做成片。</h1>
          <p>原帖完整保留，自动筛选并生成横竖双版成片，再分两封邮件发送到指定邮箱。</p>
        </div>
        <div className="scan-panel">
          <div className="scan-orbit"><span>{data.summary.highScore}</span><small>高分候选</small></div>
          <button className="primary-button" onClick={scan} disabled={isPending}>
            {isPending ? "正在处理" : "立即扫描热点"}
          </button>
          <small>
            PTT 每20分钟 · 论坛预筛 {data.minimumForumHeat} · 评论热度 {data.minimumHotScore} · 最少评论 {data.minimumComments} · X 已关闭
          </small>
        </div>
      </section>

      <section className="summary-strip" aria-label="工作台概览">
        <div><span>候选总数</span><strong>{data.summary.total}</strong></div>
        <div><span>等待审核</span><strong>{data.summary.pending}</strong></div>
        <div><span>可生成/发送</span><strong>{data.summary.ready}</strong></div>
        <div><span>邮件已发送</span><strong>{data.summary.emailed}</strong></div>
        <div className="notice-cell"><span>运行提示</span><p>{notice}</p></div>
      </section>

      <section className="workspace-grid">
        <div className="queue-panel">
          <div className="panel-heading">
            <div><span className="section-kicker">CONTENT QUEUE</span><h2>候选池</h2></div>
            <label className="search-box">
              <span>搜索</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="标题、板块或正文" />
            </label>
          </div>
          <nav className="tabs" aria-label="候选状态筛选">
            {([
              ["all", "全部"], ["pending", "待审核"], ["ready", "可成片"], ["published", "邮件投递"],
            ] as const).map(([value, label]) => (
              <button key={value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{label}</button>
            ))}
          </nav>
          <div className="candidate-list">
            {filtered.map((candidate) => (
              <div
                key={candidate.id}
                className={`candidate-row ${selected?.id === candidate.id ? "selected" : ""}`}
                onClick={() => setSelectedId(candidate.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedId(candidate.id);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <div className={`platform-tag ${candidate.platform}`}>{candidate.platform === "x" ? "X" : "PTT"}</div>
                <div className="candidate-main">
                  <div className="candidate-meta">
                    <span>{candidate.platform === "ptt" ? candidate.board : candidate.authorHandle}</span>
                    <span>{formatTime(candidate.publishedAt)}</span>
                    {candidate.isDemo && <span className="demo-chip">演示</span>}
                  </div>
                  <h3>{candidate.title}</h3>
                  <p>{candidate.translatedText.replace(/^【待配置翻译服务】/, "")}</p>
                  <div className="candidate-foot"><span>{metricText(candidate)}</span><span className={`status ${candidate.status}`}>{statusCopy[candidate.status]}</span></div>
                </div>
                <div className={`score-ring score-${candidate.score >= 80 ? "hot" : "warm"}`}><strong>{candidate.score}</strong><small>综合</small></div>
              </div>
            ))}
            {filtered.length === 0 && <div className="empty-state">没有符合当前条件的候选内容。</div>}
          </div>
        </div>

        <aside className="preview-panel">
          {selected ? (
            <>
              <div className="panel-heading compact">
                <div><span className="section-kicker">VIDEO PREVIEW</span><h2>成片预览</h2></div>
                <span className={`status ${selected.status}`}>{statusCopy[selected.status]}</span>
              </div>
              <div className="phone-frame">
                {selected.videoPath ? (
                  <video src={selected.videoPath} controls playsInline>
                    <track kind="captions" src="/captions-empty.vtt" srcLang="zh-CN" label="画面内含中文字幕" default />
                  </video>
                ) : selected.screenshotPath ? (
                  <Image src={selected.screenshotPath} alt="候选视频海报" width={1080} height={1920} unoptimized />
                ) : (
                  <div className="phone-canvas">
                    <div className="preview-title"><small>{topicDisplayName(selected.topic)}</small><strong>{selected.title}</strong></div>
                    <div className={`source-preview ${selected.platform}`}>
                      <div><b>{selected.platform === "x" ? `${selected.authorName} ${selected.authorHandle ?? ""}` : `PTT · ${selected.board}`}</b><span>原帖</span></div>
                      <p>{selected.originalText}</p>
                    </div>
                    <div className="translation-preview"><small>中文翻译</small><p>{selected.translatedText.replace(/^【待配置翻译服务】/, "")}</p></div>
                    <div className="ai-label">背景音乐 / 无旁白</div>
                  </div>
                )}
              </div>
              <div className="selected-details">
                <div><span>来源</span><a href={selected.sourceUrl} target="_blank" rel="noreferrer">打开原帖</a></div>
                <div><span>评论</span><strong>共 {selected.metrics.replies ?? selected.replies.length} 条 · 视频展示最多 100 条</strong></div>
                <div><span>评论热度</span><strong>{selected.metrics.hotScore ?? selected.score} · {selected.metrics.uniqueCommenters ?? 0} 人 · {selected.metrics.commentsPerHour ?? 0}/小时</strong></div>
                <div><span>评论质量</span><strong>均长 {selected.metrics.averageCommentLength ?? 0} 字 · 重复 {Math.round((selected.metrics.commentRepetitionRate ?? 0) * 100)}% · 大陆相关 {selected.metrics.mainlandRelevance ?? 0}</strong></div>
                <div><span>风险</span><strong>{selected.riskLevel === "low" ? "低风险" : "需留意"}</strong></div>
              </div>
              <div className="action-row">
                {selected.status === "review_pending" && (
                  <>
                    <button className="ghost-button danger" onClick={() => review(selected, "reject")} disabled={isPending}>忽略</button>
                    <button className="primary-button" onClick={() => review(selected, "approve")} disabled={isPending}>审核通过</button>
                  </>
                )}
                {selected.status === "approved" && <button className="primary-button wide" onClick={() => render(selected)} disabled={isPending}>生成横竖双版视频</button>}
                {selected.status === "rendered" && !selected.verticalVideoPath && <button className="primary-button wide" onClick={() => render(selected)} disabled={isPending}>补生成横竖双版</button>}
                {selected.status === "rendered" && selected.verticalVideoPath && <button className="primary-button wide" onClick={() => sendEmail(selected)} disabled={isPending}>发送横竖成片到邮箱</button>}
                {selected.status === "email_queued" && <button className="ghost-button wide" disabled>等待邮件发送</button>}
                {selected.status === "emailing" && <button className="ghost-button wide" disabled>正在发送两封邮件</button>}
                {selected.status === "emailed" && <button className="ghost-button wide" disabled>已发送到 853066732@qq.com</button>}
                {selected.status === "publishing" && <button className="ghost-button wide" disabled>浏览器正在处理三平台任务</button>}
                {selected.status === "published" && <button className="ghost-button wide" disabled>三个平台均已提交</button>}
              </div>
            </>
          ) : <div className="empty-state">选择一条候选内容查看成片。</div>}
        </aside>
      </section>

      <AnimalVideoStudio mode="production" />
        </>
      ) : (
        <>
      <section className="publishing-intro">
        <div><span className="section-kicker">DELIVERY CENTER</span><h1>发布先统一收口到邮箱。</h1></div>
        <p>横版、竖版和素材来源清单都从这里交付。平台发布暂不自动操作账号。</p>
      </section>

      <section className="publication-panel">
        <div className="panel-heading compact"><div><span className="section-kicker">EMAIL DELIVERY</span><h2>邮件投递中心</h2></div><p>横竖分信 · 失败重试 · 已发送不重复</p></div>
        <div className="publication-grid">
          <article><span>收件邮箱</span><strong>853066732@qq.com</strong><p>QQ SMTP 安全连接</p><small>授权码只保存在本机配置</small></article>
          <article><span>投递任务</span><strong>{data.emailDeliveries.length}</strong><p>每轮最多选择 1 篇新帖</p><small>{data.emailDeliveries[0] ? `${emailStatusCopy[data.emailDeliveries[0].status]}${data.emailDeliveries[0].lastError ? ` · ${data.emailDeliveries[0].lastError}` : ""}` : "暂无邮件任务"}</small></article>
          <article><span>附件策略</span><strong>2 封</strong><p>横版与竖版分开发送</p><small>单封附件安全上限 18MB</small></article>
        </div>
      </section>
      <AnimalVideoStudio mode="publishing" />
        </>
      )}
    </main>
  );
}
