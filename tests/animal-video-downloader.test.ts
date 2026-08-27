import assert from "node:assert/strict";
import test from "node:test";

import { runCommand } from "../lib/animal-video/command";
import { buildDownloaderInvocation } from "../lib/animal-video/downloader";

test("下载器使用参数数组限制为单视频和受控输出目录", () => {
  const invocation = buildDownloaderInvocation(
    "https://www.tiktok.com/@cat/video/abc123?x=$(echo hacked)",
    "D:\\media\\candidate-1",
    {
      executablePath: "D:\\tools\\yt-dlp.exe",
      cookiesPath: "D:\\private\\cookies.txt",
    },
  );

  assert.equal(invocation.command, "D:\\tools\\yt-dlp.exe");
  assert.deepEqual(invocation.args, [
    "--no-playlist",
    "--no-progress",
    "--merge-output-format",
    "mp4",
    "--remux-video",
    "mp4",
    "--cookies",
    "D:\\private\\cookies.txt",
    "--output",
    "D:\\media\\candidate-1\\source.%(ext)s",
    "https://www.tiktok.com/@cat/video/abc123?x=$(echo hacked)",
  ]);
});

test("命令执行器把 shell 元字符作为普通参数传递", async () => {
  const dangerous = "$(echo should-not-run);`whoami`;&calc";
  const result = await runCommand(process.execPath, [
    "-e",
    "process.stdout.write(process.argv[1])",
    dangerous,
  ]);

  assert.equal(result.stdout, dangerous);
  assert.equal(result.stderr, "");
});

test("命令不存在时返回可操作的配置错误", async () => {
  await assert.rejects(
    runCommand("definitely-missing-animal-video-command", ["--version"]),
    /找不到外部命令.*MEDIA_DOWNLOADER_PATH/,
  );
});
