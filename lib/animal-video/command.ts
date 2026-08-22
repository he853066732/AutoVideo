import { spawn } from "node:child_process";
import path from "node:path";

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

export interface CommandResult {
  stdout: string;
  stderr: string;
}

export function runCommand(
  command: string,
  args: string[],
  options: { cwd?: string } = {},
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let outputBytes = 0;
    let settled = false;

    const collect = (target: Buffer[], chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_OUTPUT_BYTES) {
        child.kill();
        if (!settled) {
          settled = true;
          reject(new Error("外部命令输出超过安全上限"));
        }
        return;
      }
      target.push(chunk);
    };
    child.stdout.on("data", (chunk: Buffer) => collect(stdout, chunk));
    child.stderr.on("data", (chunk: Buffer) => collect(stderr, chunk));
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      if (error.code === "ENOENT") {
        reject(new Error(
          `找不到外部命令 ${path.basename(command)}，请检查 MEDIA_DOWNLOADER_PATH 或 FFPROBE_PATH`,
        ));
        return;
      }
      reject(error);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      const result = {
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
      };
      if (code === 0) {
        resolve(result);
        return;
      }
      const detail = (result.stderr || result.stdout).trim().slice(-2000);
      reject(new Error(
        `${path.basename(command)} 执行失败（退出码 ${code ?? "未知"}）${detail ? `：${detail}` : ""}`,
      ));
    });
  });
}

