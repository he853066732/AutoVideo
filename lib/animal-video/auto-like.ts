export function parseAutoLikeCategories(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20 || value.some((item) => typeof item !== "string" || !item.trim() || item.trim().length > 50)) {
    throw new Error("自动点赞分类无效：最多 20 个，每个 1 到 50 字");
  }
  return [...new Set(value.map((item: string) => item.trim().toLowerCase()))];
}

export function matchesAutoLikeCategories(labels: string[] | undefined, categories: string[]) {
  const prefix = /^(大类|小类|场景|形式)[:：]/;
  const normalized = (labels ?? []).filter((label) => !label.startsWith("风险:")).map((label) => label.replace(prefix, "").trim().toLowerCase());
  return categories.some((category) => normalized.includes(category.replace(prefix, "").trim().toLowerCase()));
}
