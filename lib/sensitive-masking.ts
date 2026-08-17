import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export type MaskKind = "plain" | "block" | "china" | "taiwan";

export interface MaskSegment {
  kind: MaskKind;
  text: string;
}

export interface SensitiveMaskingConfig {
  blockedWords: string[];
  taiwanImageDataUrl?: string;
}

export function loadSensitiveMaskingConfig(_options?: {
  blockedWordsPath?: string;
  taiwanImagePath?: string;
}): SensitiveMaskingConfig {
  const options = _options ?? {};
  const blockedWordsPath = options.blockedWordsPath?.trim()
    || process.env.BLOCKED_WORDS_PATH?.trim()
    || path.join(process.cwd(), "config", "blocked-words.txt");
  const taiwanImagePath = options.taiwanImagePath?.trim()
    || process.env.PTT_TAIWAN_REPLACEMENT_IMAGE?.trim()
    || path.join(process.cwd(), "assets", "masks", "taiwan-replacement.jpg");

  const blockedWords = existsSync(/* turbopackIgnore: true */ blockedWordsPath)
    ? parseBlockedWords(readFileSync(/* turbopackIgnore: true */ blockedWordsPath, "utf8"))
    : [];
  let taiwanImageDataUrl: string | undefined;
  if (existsSync(/* turbopackIgnore: true */ taiwanImagePath)) {
    const extension = path.extname(taiwanImagePath).toLowerCase();
    const mimeType = extension === ".png"
      ? "image/png"
      : extension === ".webp"
        ? "image/webp"
        : "image/jpeg";
    taiwanImageDataUrl = `data:${mimeType};base64,${readFileSync(/* turbopackIgnore: true */ taiwanImagePath).toString("base64")}`;
  }
  return { blockedWords, taiwanImageDataUrl };
}

const SPECIAL_TERMS: Array<{ kind: "china" | "taiwan"; term: string }> = [
  { kind: "china", term: "中国" },
  { kind: "china", term: "中國" },
  { kind: "taiwan", term: "台湾" },
  { kind: "taiwan", term: "台灣" },
  { kind: "taiwan", term: "臺灣" },
];

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function everyMatch(text: string, term: string) {
  const indexes: number[] = [];
  let start = 0;
  while (start <= text.length - term.length) {
    const index = text.indexOf(term, start);
    if (index < 0) break;
    indexes.push(index);
    start = index + 1;
  }
  return indexes;
}

export function parseBlockedWords(source: string): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const rawLine of source.split(/\r?\n/)) {
    const word = rawLine.trim();
    if (!word || word.startsWith("#") || seen.has(word)) continue;
    seen.add(word);
    words.push(word);
  }
  return words;
}

export function segmentSensitiveText(text: string, blockedWords: string[]): MaskSegment[] {
  if (!text) return [];

  const blockedCoverage = Array.from({ length: text.length }, () => false);
  for (const word of blockedWords) {
    if (!word) continue;
    for (const start of everyMatch(text, word)) {
      for (let index = start; index < start + word.length; index += 1) {
        blockedCoverage[index] = true;
      }
    }
  }

  const specialStarts = new Map<number, { kind: "china" | "taiwan"; length: number }>();
  const specialCoverage = Array.from({ length: text.length }, () => false);
  for (const special of SPECIAL_TERMS) {
    for (const start of everyMatch(text, special.term)) {
      specialStarts.set(start, { kind: special.kind, length: special.term.length });
      for (let index = start; index < start + special.term.length; index += 1) {
        specialCoverage[index] = true;
      }
    }
  }

  const segments: MaskSegment[] = [];
  let index = 0;
  while (index < text.length) {
    const special = specialStarts.get(index);
    if (special) {
      segments.push({ kind: special.kind, text: text.slice(index, index + special.length) });
      index += special.length;
      continue;
    }

    const kind: MaskKind = blockedCoverage[index] ? "block" : "plain";
    let end = index + 1;
    while (
      end < text.length &&
      !specialStarts.has(end) &&
      !specialCoverage[end] &&
      (blockedCoverage[end] ? "block" : "plain") === kind
    ) {
      end += 1;
    }
    segments.push({ kind, text: text.slice(index, end) });
    index = end;
  }
  return segments;
}

export function renderMaskedText(
  text: string,
  blockedWords: string[],
  taiwanImageDataUrl?: string,
): string {
  return segmentSensitiveText(text, blockedWords).map((segment) => {
    if (segment.kind === "plain") return escapeHtml(segment.text);
    const units = Math.max(1, [...segment.text].length);
    const opening = `<span class="sensitive-mask sensitive-mask--${segment.kind}" data-mask-kind="${segment.kind}" style="--mask-units:${units}">`;
    if (segment.kind === "china") {
      return `${opening}<span class="sensitive-mask__replacement">大陆</span></span>`;
    }
    if (segment.kind === "taiwan") {
      const replacement = taiwanImageDataUrl
        ? `<img class="sensitive-mask__image" src="${escapeHtml(taiwanImageDataUrl)}" alt="" />`
        : '<span class="sensitive-mask__replacement">🐸</span>';
      return `${opening}${replacement}</span>`;
    }
    return `${opening}<span class="sensitive-mask__pixels" aria-hidden="true"></span></span>`;
  }).join("");
}
