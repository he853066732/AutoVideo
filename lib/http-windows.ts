import { spawn } from "node:child_process";
import path from "node:path";

function fetchWithPowerShell(url: string, cookie: string, userAgent: string) {
  return new Promise<string>((resolve, reject) => {
    const script = path.join(process.cwd(), "scripts", "fetch-url.ps1");
    const child = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        script,
        "-Url",
        url,
        "-Cookie",
        cookie,
        "-UserAgent",
        userAgent,
      ],
      { windowsHide: true },
    );
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => output.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(Buffer.concat(output).toString("utf8"));
      else reject(new Error(Buffer.concat(errors).toString("utf8").trim() || `网页请求失败：${code}`));
    });
  });
}

export async function fetchPublicHtml(
  url: string,
  options: { cookie?: string; userAgent?: string } = {},
) {
  const cookie = options.cookie ?? "";
  const userAgent = options.userAgent ?? "XPTT-Hotspot-Studio/0.1";
  if (process.platform === "win32") {
    return fetchWithPowerShell(url, cookie, userAgent);
  }
  const response = await fetch(url, {
    headers: { Cookie: cookie, "User-Agent": userAgent },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`网页返回 ${response.status}`);
  return response.text();
}
