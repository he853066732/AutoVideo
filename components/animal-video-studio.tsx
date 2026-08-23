"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import type {
  AnimalDashboardSnapshot,
  AnimalDiscoveryKind,
  AnimalEditProject,
  AnimalMediaCandidate,
  AnimalRightsBasis,
  AnimalSourcePlatform,
} from "../lib/animal-video/types";

type AnimalStudioMode = "production" | "publishing";

const EMPTY_SNAPSHOT: AnimalDashboardSnapshot = {
  candidates: [],
  projects: [],
  emailDeliveries: [],
  discoverySources: [],
  discoveryRuns: [],
};

const PLATFORM_LABELS: Record<AnimalSourcePlatform, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  douyin: "抖音",
  xiaohongshu: "小红书",
};

const STATUS_LABELS: Record<AnimalMediaCandidate["status"], string> = {
  review_pending: "待审核",
  discovered_pending: "自动发现候选",
  approved: "可下载",
  downloading: "下载中",
  downloaded: "已入素材库",
  download_action_required: "需要人工获取",
  rejected: "已忽略",
  failed: "处理失败",
};

const PROJECT_STATUS_LABELS: Record<AnimalEditProject["status"], string> = {
  draft: "待渲染",
  rendering: "渲染中",
  rendered: "待发邮件",
  email_queued: "等待邮件",
  emailing: "邮件发送中",
  emailed: "已发邮箱",
  failed: "渲染失败",
};

interface ClipSettings {
  selected: boolean;
  inSeconds: number;
  outSeconds: number;
}

export function discoverySourceRequest(kind: AnimalDiscoveryKind, queryOrUrl: string) {
  return kind === "recommendation" ? "for-you" : queryOrUrl;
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

function initialClip(candidate: AnimalMediaCandidate): ClipSettings {
  return {
    selected: false,
    inSeconds: 0,
    outSeconds: Math.min(6, candidate.asset?.durationSeconds ?? 6),
  };
}

export function AnimalVideoStudio({
  mode,
  initialSnapshot = EMPTY_SNAPSHOT,
}: {
  mode: AnimalStudioMode;
  initialSnapshot?: AnimalDashboardSnapshot;
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [notice, setNotice] = useState("先确认素材权利，再下载和剪辑。");
  const [isPending, startTransition] = useTransition();
  const [sourceUrl, setSourceUrl] = useState("");
  const [title, setTitle] = useState("");
  const [creatorName, setCreatorName] = useState("");
  const [creatorHandle, setCreatorHandle] = useState("");
  const [rightsBasis, setRightsBasis] = useState<AnimalRightsBasis>("unknown");
  const [rightsNote, setRightsNote] = useState("");
  const [projectTitle, setProjectTitle] = useState("");
  const [discoveryPlatform, setDiscoveryPlatform] = useState<AnimalSourcePlatform>("youtube");
  const [discoveryKind, setDiscoveryKind] = useState<AnimalDiscoveryKind>("keyword");
  const [discoveryQuery, setDiscoveryQuery] = useState("");
  const [discoveryInterval, setDiscoveryInterval] = useState(60);
  const [minimumPopularity, setMinimumPopularity] = useState(0);
  const [libraryCategory, setLibraryCategory] = useState("all");
  const [discoveryRights, setDiscoveryRights] = useState<Record<string, {
    rightsBasis: Exclude<AnimalRightsBasis, "unknown">;
    rightsNote: string;
  }>>({});
  const [clips, setClips] = useState<Record<string, ClipSettings>>(() => Object.fromEntries(
    initialSnapshot.candidates
      .filter((candidate) => candidate.asset)
      .map((candidate) => [candidate.id, initialClip(candidate)]),
  ));

  const applySnapshot = (next: AnimalDashboardSnapshot) => {
    setSnapshot(next);
    setClips((current) => {
      const merged = { ...current };
      for (const candidate of next.candidates) {
        if (candidate.asset && !merged[candidate.id]) merged[candidate.id] = initialClip(candidate);
      }
      return merged;
    });
  };

  const refresh = async () => {
    applySnapshot(await requestJson<AnimalDashboardSnapshot>("/api/animal-videos", {
      cache: "no-store",
    }));
  };

  useEffect(() => {
    let active = true;
    void requestJson<AnimalDashboardSnapshot>("/api/animal-videos", { cache: "no-store" })
      .then((next) => {
        if (active) applySnapshot(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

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

  const selectedItems = useMemo(() => snapshot.candidates
    .filter((candidate) => candidate.asset && clips[candidate.id]?.selected)
    .map((candidate) => ({
      candidateId: candidate.id,
      inSeconds: clips[candidate.id]!.inSeconds,
      outSeconds: clips[candidate.id]!.outSeconds,
    })), [clips, snapshot.candidates]);

  const libraryCategories = useMemo(() => [...new Set(snapshot.candidates.map((candidate) => (
    candidate.visualLabels?.find((label) => label.startsWith("大类:")) ?? "未分类"
  )))].sort(), [snapshot.candidates]);

  const visibleCandidates = useMemo(() => snapshot.candidates.filter((candidate) => (
    libraryCategory === "all"
    || (candidate.visualLabels?.find((label) => label.startsWith("大类:")) ?? "未分类") === libraryCategory
  )), [libraryCategory, snapshot.candidates]);

  const importSource = () => execute("导入素材", async () => {
    await requestJson("/api/animal-videos", {
      method: "POST",
      body: JSON.stringify({
        sourceUrl,
        title,
        creatorName,
        creatorHandle,
        rightsBasis,
        rightsNote,
      }),
    });
    setSourceUrl("");
    setTitle("");
    setCreatorName("");
    setCreatorHandle("");
    setRightsBasis("unknown");
    setRightsNote("");
  });

  const review = (candidate: AnimalMediaCandidate, action: "approve" | "reject") =>
    execute(action === "approve" ? "审核素材" : "忽略素材", async () => {
      await requestJson(`/api/animal-videos/${candidate.id}/review`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
    });

  const download = (candidate: AnimalMediaCandidate) => execute("下载素材", async () => {
    await requestJson(`/api/animal-videos/${candidate.id}/download`, { method: "POST" });
  });

  const createProject = () => execute("创建剪辑项目", async () => {
    await requestJson("/api/animal-projects", {
      method: "POST",
      body: JSON.stringify({ title: projectTitle, items: selectedItems }),
    });
    setProjectTitle("");
    setClips((current) => Object.fromEntries(
      Object.entries(current).map(([id, settings]) => [id, { ...settings, selected: false }]),
    ));
  });

  const createDiscoverySource = () => execute("添加发现来源", async () => {
    await requestJson("/api/animal-discovery-sources", {
      method: "POST",
      body: JSON.stringify({
        platform: discoveryPlatform,
        kind: discoveryKind,
        queryOrUrl: discoverySourceRequest(discoveryKind, discoveryQuery),
        intervalMinutes: discoveryInterval,
        maxResults: 10,
        minimumPopularity: discoveryKind === "recommendation" ? minimumPopularity : 0,
      }),
    });
    setDiscoveryQuery("");
  });

  const runDiscoverySource = (id: string) => execute("扫描发现来源", async () => {
    await requestJson(`/api/animal-discovery-sources/${id}/run`, { method: "POST" });
  });

  const openDiscoveryLogin = () => execute("打开登录浏览器", async () => {
    if (discoveryPlatform === "youtube") throw new Error("YouTube 使用官方 API，不需要浏览器登录");
    await requestJson("/api/animal-discovery-login", {
      method: "POST",
      body: JSON.stringify({ platform: discoveryPlatform }),
    });
  });

  const rightsFor = (candidate: AnimalMediaCandidate) => discoveryRights[candidate.id] ?? {
    rightsBasis: "authorized" as const,
    rightsNote: "",
  };

  const updateDiscoveredRights = (candidate: AnimalMediaCandidate) => execute("记录素材授权", async () => {
    const rights = rightsFor(candidate);
    await requestJson(`/api/animal-videos/${candidate.id}/rights`, {
      method: "POST",
      body: JSON.stringify(rights),
    });
  });

  const renderProject = (project: AnimalEditProject) => execute("渲染横竖成片", async () => {
    await requestJson(`/api/animal-projects/${project.id}/render`, { method: "POST" });
  });

  const emailProject = (project: AnimalEditProject) => execute("发送动物成片邮件", async () => {
    await requestJson(`/api/animal-projects/${project.id}/email`, { method: "POST" });
  });

  const updateClip = (candidate: AnimalMediaCandidate, patch: Partial<ClipSettings>) => {
    setClips((current) => ({
      ...current,
      [candidate.id]: { ...(current[candidate.id] ?? initialClip(candidate)), ...patch },
    }));
  };

  if (mode === "publishing") {
    return (
      <section className="animal-studio animal-publishing">
        <div className="panel-heading compact">
          <div><span className="section-kicker">ANIMAL DELIVERY</span><h2>可爱动物发布队列</h2></div>
          <p>{notice}</p>
        </div>
        <div className="animal-project-grid">
          {snapshot.projects.map((project) => {
            const delivery = snapshot.emailDeliveries.find((item) => item.projectId === project.id);
            return (
              <article className="animal-project-card" key={project.id}>
                <div className="animal-card-heading">
                  <div><small>{project.items.length} 段素材</small><h3>{project.title}</h3></div>
                  <span className={`status ${project.status}`}>{PROJECT_STATUS_LABELS[project.status]}</span>
                </div>
                <div className="animal-output-links">
                  {project.landscapeVideoPath && <a href={project.landscapeVideoPath} target="_blank" rel="noreferrer">横版成片</a>}
                  {project.portraitVideoPath && <a href={project.portraitVideoPath} target="_blank" rel="noreferrer">竖版成片</a>}
                  {project.sourceManifestPath && <a href={project.sourceManifestPath} target="_blank" rel="noreferrer">素材来源清单</a>}
                </div>
                {delivery?.lastError && <p className="animal-error">{delivery.lastError}</p>}
                {project.status === "rendered" && (
                  <button className="primary-button wide" disabled={isPending} onClick={() => emailProject(project)}>
                    发送横竖成片到邮箱
                  </button>
                )}
                {project.status === "email_queued" && <button className="ghost-button wide" disabled>等待邮件发送</button>}
                {project.status === "emailing" && <button className="ghost-button wide" disabled>邮件发送中</button>}
                {project.status === "emailed" && <button className="ghost-button wide" disabled>横竖成片已发送</button>}
              </article>
            );
          })}
          {snapshot.projects.length === 0 && <div className="empty-state">还没有动物视频成片。</div>}
        </div>
      </section>
    );
  }

  return (
    <section className="animal-studio">
      <div className="panel-heading compact">
        <div><span className="section-kicker">MEDIA PRODUCTION</span><h2>分类素材库</h2></div>
        <div className="source-chip-row">
          {Object.values(PLATFORM_LABELS).map((label) => <span key={label}>{label}</span>)}
        </div>
      </div>
      <div className="animal-discovery-panel">
        <div className="animal-import-copy">
          <span className="section-kicker">AUTO DISCOVERY</span>
          <h3>自动发现</h3>
          <p>YouTube 使用官方搜索；其余平台仅从你的已登录浏览器页面读取可见链接。所有结果仍需确认授权。</p>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); createDiscoverySource(); }}>
          <div className="animal-form-row">
            <label>平台<select value={discoveryPlatform} onChange={(event) => setDiscoveryPlatform(event.target.value as AnimalSourcePlatform)}>{Object.entries(PLATFORM_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            <label>来源类型<select value={discoveryKind} onChange={(event) => setDiscoveryKind(event.target.value as AnimalDiscoveryKind)}><option value="keyword">关键词</option><option value="creator">创作者页/频道</option>{discoveryPlatform === "tiktok" && <option value="recommendation">授权推荐流</option>}</select></label>
          </div>
          <div className="animal-form-row">
            {discoveryKind === "recommendation" ? (
              <p className="animal-feed-note">将使用你的 TikTok 授权推荐流。</p>
            ) : (
              <label>{discoveryKind === "keyword" ? "关键词" : "频道 ID 或创作者页面"}<input value={discoveryQuery} maxLength={240} onChange={(event) => setDiscoveryQuery(event.target.value)} required /></label>
            )}
            <label>扫描间隔（分钟）<input type="number" min="15" max="1440" value={discoveryInterval} onChange={(event) => setDiscoveryInterval(Number(event.target.value))} required /></label>
            {discoveryKind === "recommendation" && <label>最低热度（点赞）<input type="number" min="0" step="1" value={minimumPopularity} onChange={(event) => setMinimumPopularity(Number(event.target.value))} required /></label>}
          </div>
          <div className="animal-card-actions">
            <button className="ghost-button" type="button" disabled={isPending || discoveryPlatform === "youtube"} onClick={openDiscoveryLogin}>打开登录浏览器</button>
            <button className="primary-button" type="submit" disabled={isPending}>添加发现来源</button>
          </div>
          {discoveryPlatform !== "youtube" && <small>完成登录或验证后，请关闭该浏览器窗口，再点击“立即扫描”。</small>}
        </form>
        <div className="animal-discovery-list">
          {snapshot.discoverySources.map((source) => <div className="animal-discovery-source" key={source.id}>
            <div><strong>{PLATFORM_LABELS[source.platform]} · {source.kind === "keyword" ? "关键词" : source.kind === "creator" ? "创作者" : "授权推荐流"}</strong><small>{source.queryOrUrl} · 每 {source.intervalMinutes} 分钟{source.kind === "recommendation" ? ` · 最低热度 ${source.minimumPopularity.toLocaleString()}` : ""}</small>{source.lastError && <small className="animal-error">{source.lastError}</small>}</div>
            <button className="ghost-button" disabled={isPending || source.status === "running"} onClick={() => runDiscoverySource(source.id)}>立即扫描</button>
          </div>)}
          {snapshot.discoverySources.length === 0 && <small>尚未配置自动发现来源。</small>}
        </div>
      </div>
      <div className="animal-import-grid">
        <div className="animal-import-copy">
          <h3>从分享链接进入素材库</h3>
          <p>只处理自有、已获作者授权或许可允许二次制作的素材。链接负责定位，权利记录决定能否下载。</p>
          <div className="animal-notice">{notice}</div>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); importSource(); }}>
          <label>视频分享链接<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} required /></label>
          <div className="animal-form-row">
            <label>素材标题<input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
            <label>原作者<input value={creatorName} onChange={(event) => setCreatorName(event.target.value)} required /></label>
          </div>
          <div className="animal-form-row">
            <label>作者账号<input value={creatorHandle} onChange={(event) => setCreatorHandle(event.target.value)} /></label>
            <label>权利依据
              <select value={rightsBasis} onChange={(event) => setRightsBasis(event.target.value as AnimalRightsBasis)}>
                <option value="owned">本人拥有</option>
                <option value="authorized">作者授权</option>
                <option value="licensed">许可素材</option>
                <option value="unknown">尚未确认</option>
              </select>
            </label>
          </div>
          <label>授权或许可说明<textarea value={rightsNote} onChange={(event) => setRightsNote(event.target.value)} rows={2} /></label>
          <button className="primary-button" type="submit" disabled={isPending}>加入素材候选</button>
        </form>
      </div>

      <div className="animal-card-actions">
        <label>素材分类<select value={libraryCategory} onChange={(event) => setLibraryCategory(event.target.value)}><option value="all">全部分类</option>{libraryCategories.map((category) => <option value={category} key={category}>{category}</option>)}</select></label>
      </div>
      <div className="animal-candidate-list">
        {visibleCandidates.map((candidate) => {
          const clip = clips[candidate.id] ?? initialClip(candidate);
          return (
            <article className="animal-candidate-card" key={candidate.id}>
              <div className="animal-thumbnail">
                {candidate.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Platform image domains are discovered at runtime and cannot be safely preconfigured.
                  <img src={candidate.thumbnailUrl} alt={`${candidate.title} 封面`} loading="lazy" referrerPolicy="no-referrer" />
                ) : (
                  <span>暂无预览</span>
                )}
              </div>
              <div className={`animal-platform ${candidate.sourcePlatform}`}>{PLATFORM_LABELS[candidate.sourcePlatform]}</div>
              <div className="animal-candidate-body">
                <div className="animal-card-heading">
                  <div><small>{candidate.creatorName}{candidate.creatorHandle ? ` · ${candidate.creatorHandle}` : ""}</small><h3>{candidate.title}</h3></div>
                  <span className={`status ${candidate.status}`}>{STATUS_LABELS[candidate.status]}</span>
                </div>
                <p>{candidate.rightsNote || "尚未填写权利说明"}</p>
                {candidate.visualLabels?.length ? <small>分类：{candidate.visualLabels.join(" · ")}</small> : null}
                {candidate.popularity !== undefined ? <small>热度：{candidate.popularity.toLocaleString()}</small> : null}
                <a href={candidate.sourceUrl} target="_blank" rel="noreferrer">打开原始来源</a>
                {candidate.lastError && <p className="animal-error">{candidate.lastError}</p>}
                {candidate.status === "discovered_pending" && candidate.rightsBasis === "unknown" && (
                  <div className="animal-rights-review">
                    <strong>先记录授权依据</strong>
                    <label>权利依据<select value={rightsFor(candidate).rightsBasis} onChange={(event) => setDiscoveryRights((current) => ({
                      ...current,
                      [candidate.id]: { ...rightsFor(candidate), rightsBasis: event.target.value as Exclude<AnimalRightsBasis, "unknown"> },
                    }))}><option value="owned">本人拥有</option><option value="authorized">作者授权</option><option value="licensed">许可素材</option></select></label>
                    <label>授权或许可说明<textarea rows={2} value={rightsFor(candidate).rightsNote} onChange={(event) => setDiscoveryRights((current) => ({
                      ...current,
                      [candidate.id]: { ...rightsFor(candidate), rightsNote: event.target.value },
                    }))} placeholder="例如：授权邮件日期、许可链接或文件位置" /></label>
                    <button className="ghost-button" disabled={isPending || !rightsFor(candidate).rightsNote.trim()} onClick={() => updateDiscoveredRights(candidate)}>保存授权记录</button>
                  </div>
                )}
                {(["review_pending", "discovered_pending"] as const).includes(candidate.status as "review_pending" | "discovered_pending") && (
                  <div className="animal-card-actions">
                    <button className="ghost-button danger" disabled={isPending} onClick={() => review(candidate, "reject")}>忽略</button>
                    {candidate.rightsBasis !== "unknown" && (
                      <button className="primary-button" disabled={isPending} onClick={() => review(candidate, "approve")}>确认授权并通过</button>
                    )}
                  </div>
                )}
                {candidate.discoveryMethod && candidate.discoveryMethod !== "manual" && <small>自动发现 · {candidate.discoveryMethod === "youtube_api" ? "YouTube 官方搜索" : "浏览器页面"}</small>}
                {(candidate.status === "approved" || candidate.status === "failed") && (
                  <button className="primary-button" disabled={isPending} onClick={() => download(candidate)}>下载并检测素材</button>
                )}
                {candidate.asset && (
                  <div className="clip-editor">
                    <label className="clip-select"><input type="checkbox" checked={clip.selected} onChange={(event) => updateClip(candidate, { selected: event.target.checked })} />加入下一条合集</label>
                    <label>入点（秒）<input type="number" min="0" max={candidate.asset.durationSeconds - 1} step="0.1" value={clip.inSeconds} onChange={(event) => updateClip(candidate, { inSeconds: Number(event.target.value) })} /></label>
                    <label>出点（秒）<input type="number" min="1" max={candidate.asset.durationSeconds} step="0.1" value={clip.outSeconds} onChange={(event) => updateClip(candidate, { outSeconds: Number(event.target.value) })} /></label>
                    <small>{candidate.asset.width}×{candidate.asset.height} · {candidate.asset.durationSeconds.toFixed(1)} 秒</small>
                  </div>
                )}
              </div>
            </article>
          );
        })}
        {snapshot.candidates.length === 0 && <div className="empty-state">粘贴第一条已获许可的视频链接。</div>}
        {snapshot.candidates.length > 0 && visibleCandidates.length === 0 && <div className="empty-state">该分类暂时没有素材。</div>}
      </div>

      <div className="animal-project-builder">
        <div><span className="section-kicker">EDIT RECIPE</span><h3>animal_compilation_v1</h3><p>已选 {selectedItems.length}/5 段，总时长最多 60 秒。</p></div>
        <label>合集标题<input value={projectTitle} onChange={(event) => setProjectTitle(event.target.value)} placeholder="例如：今天也被小动物治愈" /></label>
        <button className="primary-button" disabled={isPending || selectedItems.length < 1 || selectedItems.length > 5 || !projectTitle.trim()} onClick={createProject}>创建剪辑项目</button>
      </div>

      <div className="animal-project-grid production-projects">
        {snapshot.projects.map((project) => (
          <article className="animal-project-card" key={project.id}>
            <div className="animal-card-heading"><div><small>{project.items.length} 段素材</small><h3>{project.title}</h3></div><span className={`status ${project.status}`}>{PROJECT_STATUS_LABELS[project.status]}</span></div>
            {project.lastError && <p className="animal-error">{project.lastError}</p>}
            {(["draft", "failed", "rendered"] as const).includes(project.status as "draft" | "failed" | "rendered") && (
              <button className="primary-button wide" disabled={isPending} onClick={() => renderProject(project)}>生成横竖双版视频</button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
