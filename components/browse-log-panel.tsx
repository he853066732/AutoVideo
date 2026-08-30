/* eslint-disable @next/next/no-img-element -- local evidence screenshots */
"use client";

import { useEffect, useRef, useState } from "react";
import { VISION_CATEGORY_NAMES, VISION_RISK_NAMES } from "../lib/animal-video/vision-language";
import type { BrowseLog, BrowseLogPage, BrowseLogSummary } from "../lib/animal-video/browse-log-types";

const statuses = { observed: "识别中", matched: "通过筛选", filtered: "已过滤", skipped: "已跳过", failed: "处理失败", historical: "历史记录" };
function likeText(log: Pick<BrowseLog, "liked" | "likeAction">) {
  if (log.likeAction === "liked") return "本次已点赞";
  if (log.likeAction === "already-liked") return "原已点赞";
  if (log.likeAction === "failed") return "点赞失败 / 状态未确认";
  if (log.liked === true) return "已赞（本次未操作）";
  if (log.liked === false) return "未点赞";
  return "点赞状态未记录";
}
function localImage(value?: string) {
  return value?.startsWith("/generated/animal/feed-evidence/") && !value.includes("..") ? value : undefined;
}
function time(value: string) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }

export function BrowseLogPanel() {
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<BrowseLogPage>();
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<BrowseLogSummary>();
  const [detail, setDetail] = useState<BrowseLog>();
  const [detailError, setDetailError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    const load = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      try {
        const response = await fetch(`/api/animal-browse-logs?page=${page}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("读取浏览日志失败，请刷新重试");
        const result: BrowseLogPage = await response.json();
        if (!controller.signal.aborted) { setData(result); setPage(result.page); setError(""); }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "读取失败");
      } finally { inFlight = false; }
    };
    void load();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 5000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [page, refresh]);

  useEffect(() => {
    if (!selected) { dialog.current?.close(); return; }
    dialog.current?.showModal();
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`/api/animal-browse-logs/${encodeURIComponent(selected.id)}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 404 ? "这条日志不存在" : "读取详情失败，请重试");
        const result: { log: BrowseLog } = await response.json();
        if (!controller.signal.aborted) { setDetail(result.log); setDetailError(""); }
      } catch (failure) {
        if (!controller.signal.aborted) setDetailError(failure instanceof Error ? failure.message : "读取失败");
      }
    };
    void load();
    return () => controller.abort();
  }, [selected, refresh]);

  const open = (log: BrowseLogSummary) => { setDetail(undefined); setDetailError(""); setSelected(log); };
  const storedResult = detail?.assessment?.result;
  const result = storedResult && { ...storedResult,
    majorCategory: VISION_CATEGORY_NAMES[storedResult.majorCategory] ?? storedResult.majorCategory,
    riskTags: storedResult.riskTags.map((tag) => VISION_RISK_NAMES[tag] ?? tag),
  };
  const originalUrl = detail?.sourceUrl?.startsWith("https://www.tiktok.com/@") ? detail.sourceUrl : undefined;

  return <section className="pipeline-library browse-logs" aria-labelledby="browse-log-heading">
    <div className="panel-heading"><div><span className="eyebrow">BROWSING HISTORY</span><h2 id="browse-log-heading">浏览日志</h2></div>
      <div className="button-row"><span>{data?.total ?? 0} 条</span><button className="ghost-button" onClick={() => setRefresh((value) => value + 1)}>刷新日志</button></div>
    </div>
    <p className="log-note">每 5 秒更新列表。点击记录查看截图、点赞及模型结果；旧记录缺失的信息不会补猜。</p>
    {error && <p className="log-note" role="alert">{error}</p>}
    {!data && !error && <p className="log-note">正在读取日志…</p>}
    {data?.total === 0 && <p className="log-empty">暂无浏览日志。运行识别后，跳过、过滤和失败的视频也会记录在这里。</p>}
    <div className="log-list">{data?.items.map((log) => <button className="log-row" key={log.id} onClick={() => open(log)} aria-label={`查看日志：${log.title}`}>
      {localImage(log.thumbnail) ? <img src={localImage(log.thumbnail)} alt="视频截图" loading="lazy" /> : <span className="log-no-image">无截图</span>}
      <span className="log-row-body"><strong>{log.title}</strong><small>{log.creatorName} · {time(log.createdAt)}</small></span>
      <span className="log-row-status"><span className="status">{statuses[log.status]}</span><small>{likeText(log)}</small></span>
      <span className="log-open">查看详情 →</span>
    </button>)}</div>
    {data && data.total > 0 && <div className="log-pagination"><button className="ghost-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button>
      <span>第 {data.page} / {Math.max(1, Math.ceil(data.total / data.pageSize))} 页</span>
      <button className="ghost-button" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>下一页</button></div>}

    <dialog ref={dialog} className="log-dialog" aria-labelledby="log-detail-heading" onClose={() => setSelected(undefined)}>
      <div className="log-dialog-header"><h2 id="log-detail-heading">浏览日志详情</h2><div className="button-row"><button className="ghost-button" onClick={() => setRefresh((value) => value + 1)}>刷新详情</button><button className="primary-button" onClick={() => setSelected(undefined)}>关闭</button></div></div>
      {detailError && <p role="alert">{detailError}</p>}
      {!detail && !detailError && <p>正在读取详情…</p>}
      {detail && <>
        <h3>{detail.title}</h3>
        <dl className="log-facts"><dt>浏览时间</dt><dd>{time(detail.createdAt)}</dd><dt>作者</dt><dd>{detail.creatorName}</dd>
          <dt>处理状态</dt><dd>{statuses[detail.status]} · {detail.reason ?? "暂无说明"}</dd>
          <dt>点赞情况</dt><dd>{likeText(detail)}{detail.likeError && `：${detail.likeError}`}</dd>
          <dt>视频点赞数</dt><dd>{detail.popularity === undefined ? "未记录" : detail.popularity.toLocaleString("zh-CN")}</dd>
          <dt>原视频地址</dt><dd>{originalUrl ? <a href={originalUrl} target="_blank" rel="noreferrer">{originalUrl}</a> : "未记录"}</dd>
          <dt>简介 / 原始文案</dt><dd className="log-description">{detail.description || "未读取到独立简介"}</dd>
          <dt>运行编号</dt><dd>{detail.runId ?? "历史数据未记录"}</dd>
          <dt>候选编号</dt><dd>{detail.candidateId ?? "未关联候选"}</dd>
        </dl>
        <h3>浏览截图</h3><div className="log-frames">{detail.evidenceFrames.map((frame, index) => localImage(frame.path) && <a key={`${frame.path}-${index}`} href={frame.path} target="_blank" rel="noreferrer"><img src={frame.path} alt={`第 ${index + 1} 帧截图`} /><span>第 {index + 1} 帧 · {frame.seconds.toFixed(1)} 秒</span></a>)}</div>
        {!detail.evidenceFrames.length && <p>当时未能获取截图。</p>}
        <h3>大模型识别结果</h3>
        {detail.assessment ? <><dl className="log-facts"><dt>模型</dt><dd>{detail.assessment.provider} / {detail.assessment.model}{detail.assessment.reasoning && ` / ${detail.assessment.reasoning}`}</dd>
          <dt>识别耗时</dt><dd>{(detail.assessment.durationMs / 1000).toFixed(1)} 秒</dd>
          {result && <><dt>分类</dt><dd>{result.majorCategory} / {result.minorCategory}</dd><dt>模型判断可用</dt><dd>{result.usable ? "是" : "否"}</dd>
            <dt>模型自报置信度</dt><dd>{(result.confidence * 100).toFixed(1)}%（不等于实测准确率）</dd><dt>风险标签</dt><dd>{result.riskTags.join("、") || "无"}</dd>
            <dt>判断理由</dt><dd>{result.reason}</dd></>}
          {detail.assessment.error && <><dt>识别错误</dt><dd>{detail.assessment.error}</dd></>}
        </dl>{result && <><div className="label-cloud">{result.labels.map((label) => <span key={label}>{label}</span>)}</div><details><summary>查看完整结构化结果 JSON</summary><pre className="log-json">{JSON.stringify(result, null, 2)}</pre></details></>}</>
          : <p>{detail.status === "historical" ? "这条历史日志没有保存完整模型响应，仅有当时的标签。" : detail.status === "observed" ? "正在等待模型返回，可点击刷新详情。" : "未调用模型，或当时未记录完整响应。"}</p>}
        {!detail.assessment && detail.labels && <div className="label-cloud">{detail.labels.map((label) => <span key={label}>{label}</span>)}</div>}
      </>}
    </dialog>
  </section>;
}
