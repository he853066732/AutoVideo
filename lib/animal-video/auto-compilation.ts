import { downloadAnimalCandidate } from "./download-worker";
import { renderAnimalProject } from "./renderer";
import {
  createAnimalEditProject,
  getAnimalCandidate,
  listAnimalCandidatesForCompilation,
  reviewAnimalCandidate,
} from "./repository";
import type { AnimalEditProject, AnimalMediaCandidate } from "./types";

export interface AnimalAutoCompilationInput {
  title: string;
  targetCount: number;
  compilationType?: string;
}

export interface AnimalAutoCompilationDependencies {
  download?: (candidateId: string) => Promise<AnimalMediaCandidate>;
  render?: (projectId: string) => Promise<AnimalEditProject>;
}

function validateInput(input: AnimalAutoCompilationInput) {
  if (!Number.isInteger(input.targetCount) || input.targetCount < 1 || input.targetCount > 5) {
    throw new Error("自动合辑目标段数必须在 1 到 5 之间");
  }
}

function rankedCandidates() {
  return listAnimalCandidatesForCompilation().sort((left, right) => (
    (right.discoveryScore ?? 0) - (left.discoveryScore ?? 0)
    || (right.popularity ?? 0) - (left.popularity ?? 0)
    || Date.parse(right.createdAt) - Date.parse(left.createdAt)
  ));
}

function groupedCandidates(candidates: AnimalMediaCandidate[]) {
  const groups = new Map<string, AnimalMediaCandidate[]>();
  for (const candidate of candidates) {
    if (!candidate.compilationType) continue;
    const group = groups.get(candidate.compilationType) ?? [];
    group.push(candidate);
    groups.set(candidate.compilationType, group);
  }
  return groups;
}

function firstEligibleGroup(candidates: AnimalMediaCandidate[], targetCount: number, requestedType?: string) {
  const groups = groupedCandidates(candidates);
  if (requestedType) {
    const group = groups.get(requestedType) ?? [];
    return group.length >= targetCount ? { type: requestedType, candidates: group } : undefined;
  }
  for (const [type, group] of groups) {
    if (group.length >= targetCount) return { type, candidates: group };
  }
  return undefined;
}

function groupProgress(candidates: AnimalMediaCandidate[]) {
  const groups = groupedCandidates(candidates);
  if (!groups.size) return "当前没有带结构化分类的可剪辑素材";
  return [...groups.values()].map((group) => `${group[0]?.minorCategory ?? group[0]?.compilationType} ${group.length} 条`).join("，");
}

export function createAnimalAutoCompilation(input: AnimalAutoCompilationInput) {
  validateInput(input);
  const eligible = rankedCandidates().filter((candidate) => (
    candidate.status === "downloaded"
    && candidate.asset
  ));
  const selected = firstEligibleGroup(eligible, input.targetCount, input.compilationType);
  if (!selected) return undefined;
  const candidates = selected.candidates.slice(0, input.targetCount);
  return createAnimalEditProject({
    title: input.title,
    items: candidates.map((candidate) => ({
      candidateId: candidate.id,
      inSeconds: 0,
      outSeconds: candidate.asset!.durationSeconds,
    })),
  });
}

export async function runAnimalAutoCompilation(
  input: AnimalAutoCompilationInput,
  dependencies: AnimalAutoCompilationDependencies = {},
) {
  validateInput(input);
  const download = dependencies.download ?? downloadAnimalCandidate;
  const render = dependencies.render ?? renderAnimalProject;
  const ranked = rankedCandidates();
  const usable = ranked.filter((candidate) => (
    candidate.compilationType && ((candidate.status === "downloaded" && candidate.asset)
      || (["discovered_pending", "review_pending", "approved", "failed"].includes(candidate.status) && !candidate.asset))
  ));
  const selected = firstEligibleGroup(usable, input.targetCount, input.compilationType);
  if (!selected) throw new Error(`同类型素材不足：每组需要 ${input.targetCount} 条；${groupProgress(usable)}`);
  const alreadyDownloaded = selected.candidates.filter((candidate) => candidate.status === "downloaded" && candidate.asset);
  const candidatesToDownload = selected.candidates.filter((candidate) => (
    ["discovered_pending", "review_pending", "approved", "failed"].includes(candidate.status) && !candidate.asset
  ));

  const failures: string[] = [];
  let available = alreadyDownloaded.length;
  for (const candidate of candidatesToDownload) {
    if (available >= input.targetCount) break;
    try {
      if (candidate.status !== "approved") reviewAnimalCandidate(candidate.id, "approve");
      await download(candidate.id);
      available += 1;
    } catch (error) {
      failures.push(`${candidate.title}：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (available < input.targetCount) {
    const detail = failures.length ? `；下载失败：${failures.join("；")}` : "";
    throw new Error(`自动下载后素材仍不足：需要 ${input.targetCount} 条，成功 ${available} 条${detail}`);
  }
  const project = createAnimalAutoCompilation({ ...input, compilationType: selected.type });
  if (!project) throw new Error("素材已下载，但创建自动剪辑项目失败");
  return render(project.id);
}

export async function renderAnimalCompilationFromCandidates(
  title: string,
  candidateIds: string[],
  render: (projectId: string) => Promise<AnimalEditProject> = renderAnimalProject,
) {
  if (candidateIds.length < 1 || candidateIds.length > 5) throw new Error("每个自动合辑必须包含 1 到 5 条素材");
  const candidates = candidateIds.map((id) => getAnimalCandidate(id));
  if (candidates.some((candidate) => !candidate?.asset || candidate.status !== "downloaded")) throw new Error("自动合辑只能使用已下载的素材");
  const types = new Set(candidates.map((candidate) => candidate?.compilationType).filter(Boolean));
  if (types.size !== 1 || candidates.some((candidate) => !candidate?.compilationType)) throw new Error("自动合辑只能使用同一结构化类型的素材");
  const project = createAnimalEditProject({
    title,
    items: candidates.map((candidate) => ({ candidateId: candidate!.id, inSeconds: 0, outSeconds: candidate!.asset!.durationSeconds })),
  });
  return render(project.id);
}
