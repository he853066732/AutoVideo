export const MAX_VIDEO_COMMENTS = 100;

export interface ReadingPageTimingOptions {
  charactersPerSecond: number;
  baseSeconds: number;
  perAdditionalItemSeconds: number;
  minimumSeconds: number;
  maximumSeconds: number;
}

export function paginateComments<T>(items: T[], perPage: number) {
  const pageSize = Math.max(1, Math.floor(perPage));
  const limited = items.slice(0, MAX_VIDEO_COMMENTS);
  const pages: T[][] = [];
  for (let index = 0; index < limited.length; index += pageSize) {
    pages.push(limited.slice(index, index + pageSize));
  }
  return pages;
}

function readableCharacterCount(texts: string[]) {
  return [...texts
    .join("\n")
    .replace(/https?:\/\/\S+/giu, "网址")
    .replace(/\s+/gu, "")].length;
}

export function calculateReadingPageDuration(
  texts: string[],
  options: ReadingPageTimingOptions,
) {
  const minimum = Math.max(0, options.minimumSeconds);
  const maximum = Math.max(minimum, options.maximumSeconds);
  const charactersPerSecond = Math.max(0.1, options.charactersPerSecond);
  const itemOverhead = Math.max(0, texts.length - 1)
    * Math.max(0, options.perAdditionalItemSeconds);
  const rawDuration = Math.max(0, options.baseSeconds)
    + readableCharacterCount(texts) / charactersPerSecond
    + itemOverhead;
  const roundedUp = Math.ceil(rawDuration * 2) / 2;
  return Math.min(maximum, Math.max(minimum, roundedUp));
}

export function calculateVideoDuration(
  sourcePageSeconds: number,
  commentPageSeconds: number[],
) {
  return Math.max(0, sourcePageSeconds)
    + commentPageSeconds.reduce((total, seconds) => total + Math.max(0, seconds), 0);
}

export function distributePageDuration(
  preferredPageSeconds: number[],
  limitedTotalSeconds: number,
) {
  const normalized = preferredPageSeconds.map((seconds) => Math.max(0, seconds));
  const preferredTotal = normalized.reduce((total, seconds) => total + seconds, 0);
  if (preferredTotal === 0) return normalized.map(() => 0);
  const scale = Math.max(0, limitedTotalSeconds) / preferredTotal;
  return normalized.map((seconds) => seconds * scale);
}

export function limitVideoPageDurations(
  sourcePageSeconds: number,
  commentPageSeconds: number[],
  maximumSeconds: number,
) {
  const normalizedSource = Math.max(0, sourcePageSeconds);
  const normalizedComments = commentPageSeconds.map((seconds) => Math.max(0, seconds));
  const preferredDuration = calculateVideoDuration(normalizedSource, normalizedComments);
  const maximum = Math.max(0, maximumSeconds);

  if (preferredDuration <= maximum) {
    return {
      sourcePageSeconds: normalizedSource,
      commentPageSeconds: normalizedComments,
      duration: preferredDuration,
    };
  }
  if (preferredDuration === 0) {
    return { sourcePageSeconds: 0, commentPageSeconds: normalizedComments, duration: 0 };
  }

  const scale = maximum / preferredDuration;
  const limitedSource = normalizedSource * scale;
  const limitedComments = normalizedComments.map((seconds) => seconds * scale);
  const scaledDuration = calculateVideoDuration(limitedSource, limitedComments);
  const roundingCorrection = maximum - scaledDuration;
  if (limitedComments.length > 0) {
    const lastIndex = limitedComments.length - 1;
    limitedComments[lastIndex] = Math.max(0, limitedComments[lastIndex] + roundingCorrection);
  }

  return {
    sourcePageSeconds: limitedComments.length === 0
      ? Math.max(0, limitedSource + roundingCorrection)
      : limitedSource,
    commentPageSeconds: limitedComments,
    duration: maximum,
  };
}
