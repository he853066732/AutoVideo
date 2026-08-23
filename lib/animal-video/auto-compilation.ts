import { createAnimalEditProject, listAnimalCandidates } from "./repository";

export function createAnimalAutoCompilation(input: {
  title: string;
  targetCount: number;
  clipDurationSeconds: number;
}) {
  if (!Number.isInteger(input.targetCount) || input.targetCount < 1 || input.targetCount > 5) {
    throw new Error("自动合辑目标段数必须在 1 到 5 之间");
  }
  if (!(input.clipDurationSeconds >= 1 && input.clipDurationSeconds <= 60)) {
    throw new Error("自动合辑片段时长必须在 1 到 60 秒之间");
  }
  const candidates = listAnimalCandidates().filter((candidate) => (
    candidate.status === "downloaded"
    && candidate.rightsBasis !== "unknown"
    && candidate.asset
  )).slice(0, input.targetCount);
  if (candidates.length < input.targetCount) return undefined;
  return createAnimalEditProject({
    title: input.title,
    items: candidates.map((candidate) => ({
      candidateId: candidate.id,
      inSeconds: 0,
      outSeconds: Math.min(input.clipDurationSeconds, candidate.asset!.durationSeconds),
    })),
  });
}
