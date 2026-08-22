import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

import { buildWindowsProxyEnvironment, type WindowsProxySettings } from "../lib/network/windows-proxy";

function readWindowsProxySettings(): WindowsProxySettings {
  if (process.platform !== "win32") return { enabled: false };
  const command = [
    "$settings = Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'",
    "[PSCustomObject]@{ enabled = [bool]$settings.ProxyEnable; server = $settings.ProxyServer; bypass = $settings.ProxyOverride } | ConvertTo-Json -Compress",
  ].join("; ");
  const result = spawnSync("powershell.exe", ["-NoProfile", "-Command", command], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) return { enabled: false };
  try {
    const value = JSON.parse(String(result.stdout ?? "")) as {
      enabled?: boolean;
      server?: string;
      bypass?: string;
    };
    return { enabled: Boolean(value.enabled), server: value.server, bypass: value.bypass };
  } catch {
    return { enabled: false };
  }
}

const mode = process.argv[2] === "start" ? "start" : "dev";
const proxyEnvironment = buildWindowsProxyEnvironment(readWindowsProxySettings());
if (proxyEnvironment.HTTP_PROXY || proxyEnvironment.HTTPS_PROXY) {
  console.log("已检测到 Windows 系统代理，Next.js 将通过代理访问外网。");
}

const nextCli = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, ["--use-env-proxy", nextCli, mode, ...process.argv.slice(3)], {
  env: { ...process.env, ...proxyEnvironment },
  stdio: "inherit",
  windowsHide: false,
});
child.on("error", (error) => {
  console.error(`无法启动 Next.js：${error.message}`);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
