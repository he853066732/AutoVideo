const MINOR_CATEGORY_ALIASES: Record<string, string> = {
  猫咪: "猫", 猫猫: "猫", 小猫: "猫",
  狗狗: "狗", 小狗: "狗", 犬: "狗",
};

export function normalizeMinorCategory(value: string) {
  const normalized = value.trim().toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
  return MINOR_CATEGORY_ALIASES[normalized] ?? normalized;
}

export function buildCompilationType(majorCategory: string, minorCategory: string) {
  const major = majorCategory.trim().toLowerCase();
  const minor = normalizeMinorCategory(minorCategory);
  if (!major || major === "other" || !minor) return undefined;
  return `${major}::${minor}`;
}

export function compilationTypeLabel(minorCategory?: string) {
  return minorCategory?.trim() || "同类型";
}
