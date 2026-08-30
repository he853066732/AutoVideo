import assert from "node:assert/strict";
import test from "node:test";

import { buildCompilationType, normalizeMinorCategory } from "../lib/animal-video/compilation-type";

test("剪辑类型使用结构化大类和规范化小类生成稳定键", () => {
  assert.equal(normalizeMinorCategory(" 小猫！ "), "猫");
  assert.equal(normalizeMinorCategory("狗狗"), "狗");
  assert.equal(buildCompilationType("animal_pet", "猫咪"), "animal_pet::猫");
  assert.equal(buildCompilationType("other", "无法判断"), undefined);
});
