export interface VisualFrameVerdict {
  score: number;
  labels: string[];
}

export interface VisualRuleInput {
  requiredLabels: string[];
  excludedLabels: string[];
  minimumScore: number;
  minimumMatchingFrames: number;
}

export function evaluateAnimalVisualRule(rule: VisualRuleInput, frames: VisualFrameVerdict[]) {
  const labels = new Set(frames.flatMap((frame) => frame.labels));
  if (rule.excludedLabels.some((label) => labels.has(label))) {
    return { matched: false, score: 0, labels: [...labels].sort() };
  }
  const matchingFrames = frames.filter((frame) => (
    frame.score >= rule.minimumScore && rule.requiredLabels.every((label) => frame.labels.includes(label))
  ));
  if (matchingFrames.length < rule.minimumMatchingFrames) {
    return { matched: false, score: 0, labels: [...labels].sort() };
  }
  const score = matchingFrames.reduce((sum, frame) => sum + frame.score, 0) / matchingFrames.length;
  return { matched: true, score: Math.round(score * 100) / 100, labels: [...labels].sort() };
}
