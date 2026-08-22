import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { parseProbeOutput, sha256File } from "../lib/animal-video/media-probe";

test("ffprobe JSON 会转换为稳定的媒体信息", () => {
  const result = parseProbeOutput(JSON.stringify({
    streams: [
      { codec_type: "video", width: 1080, height: 1920, duration: "12.50" },
      { codec_type: "audio", sample_rate: "48000" },
    ],
    format: { duration: "12.54", size: "345678" },
  }));

  assert.deepEqual(result, {
    durationSeconds: 12.54,
    width: 1080,
    height: 1920,
    hasAudio: true,
    fileSizeBytes: 345678,
  });
});

test("缺少视频流或有效时长时拒绝素材", () => {
  assert.throws(
    () => parseProbeOutput(JSON.stringify({
      streams: [{ codec_type: "audio" }],
      format: { duration: "8", size: "100" },
    })),
    /未检测到视频流/,
  );
  assert.throws(
    () => parseProbeOutput(JSON.stringify({
      streams: [{ codec_type: "video", width: 1, height: 1 }],
      format: { duration: "0", size: "100" },
    })),
    /时长/,
  );
});

test("素材 SHA-256 根据真实文件字节计算", async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "animal-sha-"));
  const filePath = path.join(directory, "source.mp4");
  try {
    writeFileSync(filePath, Buffer.from("animal-video-fixture", "utf8"));
    assert.equal(
      await sha256File(filePath),
      createHash("sha256").update("animal-video-fixture").digest("hex"),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
