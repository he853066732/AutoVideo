import assert from "node:assert/strict";
import test from "node:test";

import { evaluateAnimalVisualRule } from "../lib/animal-video/visual-rules";

test("视觉规则要求多帧命中且排除标签优先拒绝", () => {
  const rule = {
    requiredLabels: ["真实猫"],
    excludedLabels: ["危险"],
    minimumScore: 0.8,
    minimumMatchingFrames: 2,
  };
  assert.deepEqual(evaluateAnimalVisualRule(rule, [
    { score: 0.9, labels: ["真实猫", "互动"] },
    { score: 0.85, labels: ["真实猫"] },
    { score: 0.4, labels: [] },
  ]), { matched: true, score: 0.88, labels: ["互动", "真实猫"] });
  assert.equal(evaluateAnimalVisualRule(rule, [
    { score: 0.99, labels: ["真实猫", "危险"] },
    { score: 0.95, labels: ["真实猫"] },
  ]).matched, false);
});
