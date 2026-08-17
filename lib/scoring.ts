import type { EngagementMetrics, Topic } from "./types";

interface ScoreInput {
  metrics: EngagementMetrics;
  ageMinutes: number;
  accountWeight?: number;
  topic: Topic;
}

export function calculateHotScore({
  metrics,
  ageMinutes,
  accountWeight = 0.7,
  topic,
}: ScoreInput): number {
  const engagement =
    (metrics.likes ?? 0) * 1 +
    (metrics.reposts ?? 0) * 2.4 +
    (metrics.replies ?? 0) * 1.8 +
    (metrics.pushes ?? 0) * 2 -
    (metrics.boos ?? 0) * 0.25;
  const velocity = engagement / Math.max(ageMinutes, 8);
  const volume = Math.log10(Math.max(engagement, 1)) * 18;
  const velocityScore = Math.min(38, Math.log10(Math.max(velocity, 0.1) + 1) * 22);
  const credibility = Math.max(0, Math.min(1, accountWeight)) * 20;
  const recency = Math.max(0, 15 - ageMinutes / 24);
  const topicFit = topic === "tech" || topic === "gaming" || topic === "general" ? 10 : 0;

  return Math.round(Math.max(0, Math.min(99, volume + velocityScore + credibility + recency + topicFit)));
}

export interface PttCommentSignal {
  author: string;
  text: string;
}

export interface PttCommentHeat {
  score: number;
  totalComments: number;
  uniqueCommenters: number;
  commentsPerHour: number;
  averageCommentLength: number;
  repetitionRate: number;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function logarithmicScore(value: number, fullScoreAt: number) {
  return clamp(Math.log1p(Math.max(0, value)) / Math.log1p(fullScoreAt) * 100, 0, 100);
}

function normalizePttComment(value: string) {
  return value
    .toLocaleLowerCase("zh-CN")
    .replace(/[\p{P}\p{S}\s]+/gu, "");
}

function rounded(value: number, digits: number) {
  const multiplier = 10 ** digits;
  return Math.round(value * multiplier) / multiplier;
}

export function calculatePttCommentHeat(input: {
  comments: PttCommentSignal[];
  ageMinutes: number;
}): PttCommentHeat {
  const comments = input.comments.filter((comment) => comment.text.trim());
  const totalComments = comments.length;
  if (totalComments === 0) {
    return {
      score: 0,
      totalComments: 0,
      uniqueCommenters: 0,
      commentsPerHour: 0,
      averageCommentLength: 0,
      repetitionRate: 0,
    };
  }

  const uniqueCommenters = new Set(
    comments.map((comment) => comment.author.trim()).filter(Boolean),
  ).size;
  const normalizedComments = comments.map((comment) => normalizePttComment(comment.text));
  const averageCommentLength = normalizedComments.reduce(
    (total, comment) => total + [...comment].length,
    0,
  ) / totalComments;
  const repetitionRate = 1 - new Set(normalizedComments).size / totalComments;
  const ageHours = Math.max(Number.isFinite(input.ageMinutes) ? input.ageMinutes : 15, 15) / 60;
  const commentsPerHour = totalComments / ageHours;
  const score =
    logarithmicScore(totalComments, 100) * 0.30
    + logarithmicScore(uniqueCommenters, 60) * 0.25
    + logarithmicScore(commentsPerHour, 60) * 0.25
    + clamp(averageCommentLength / 32 * 100, 0, 100) * 0.10
    + (1 - repetitionRate) * 100 * 0.10;

  return {
    score: Math.round(clamp(score, 0, 99)),
    totalComments,
    uniqueCommenters,
    commentsPerHour: rounded(commentsPerHour, 2),
    averageCommentLength: rounded(averageCommentLength, 2),
    repetitionRate: rounded(repetitionRate, 4),
  };
}

const blockedPatterns: Array<[RegExp, string]> = [
  [/(政治|選舉|军队|軍隊|战争|戰爭|地缘|地緣|制裁)/i, "政治军事等高风险内容"],
  [/(破解|盗版|盜版|外挂|外掛|私服|磁力|种子|種子)/i, "盗版或作弊风险"],
  [/(自杀|自殺|血腥|未成年.{0,8}(性|裸))/i, "人身安全风险"],
  [/(博彩|赌博|賭博|下注|币圈|幣圈|荐股|薦股)/i, "博彩或金融风险"],
  [/(爆料|实锤|實錘|骗子|騙子|诈骗|詐騙).{0,18}(姓名|本人|公司)/i, "未经核实的指控"],
];

const piiPatterns: Array<[RegExp, string]> = [
  [/\b1[3-9]\d{9}\b/, "疑似手机号码"],
  [/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/, "疑似邮箱"],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/, "疑似IP地址"],
];

export function moderateContent(text: string) {
  const reasons: string[] = [];
  let hasBlockedPattern = false;
  for (const [pattern, reason] of blockedPatterns) {
    if (pattern.test(text)) {
      reasons.push(reason);
      hasBlockedPattern = true;
    }
  }
  for (const [pattern, reason] of piiPatterns) {
    if (pattern.test(text)) reasons.push(reason);
  }
  const uniqueReasons = [...new Set(reasons)];
  const riskLevel = hasBlockedPattern || uniqueReasons.length > 1
    ? "high"
    : uniqueReasons.length === 1
      ? "medium"
      : "low";

  return {
    passed: riskLevel !== "high",
    riskLevel: riskLevel as "low" | "medium" | "high",
    reasons: uniqueReasons,
  };
}
