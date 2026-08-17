import assert from "node:assert/strict";
import test from "node:test";

import {
  candidateDistributionStatus,
  postSubmitFailureStatus,
} from "../lib/publication-state";

test("入队或发布中的任务只会把候选内容标记为 publishing", () => {
  assert.equal(candidateDistributionStatus(["queued", "queued", "queued"]), "publishing");
  assert.equal(
    candidateDistributionStatus(["submitted", "uploading", "queued"]),
    "publishing",
  );
});

test("三个平台全部提交成功后，候选内容才标记为 published", () => {
  assert.equal(
    candidateDistributionStatus(["submitted", "published", "submitted"]),
    "published",
  );
});

test("点击发布后的不确定错误进入人工处理，避免自动重试造成重复投稿", () => {
  assert.equal(postSubmitFailureStatus("submitting"), "action_required");
  assert.equal(postSubmitFailureStatus("submitted"), "action_required");
  assert.equal(postSubmitFailureStatus("uploading"), "failed");
});
