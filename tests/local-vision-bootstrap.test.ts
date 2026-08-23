import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const scriptsRoot = path.join(process.cwd(), "scripts");

test("一键本地视觉安装器提供 BAT 入口、检查模式和单并发服务启动", () => {
  const batPath = path.join(scriptsRoot, "setup-local-vision.bat");
  const powershellPath = path.join(scriptsRoot, "setup-local-vision.ps1");
  assert.equal(existsSync(batPath), true);
  assert.equal(existsSync(powershellPath), true);

  const bat = readFileSync(batPath, "utf8");
  const powershell = readFileSync(powershellPath, "utf8");
  assert.match(bat, /setup-local-vision\.ps1/i);
  assert.match(powershell, /CheckOnly/);
  assert.match(powershell, /ggml\.llamacpp/);
  assert.match(powershell, /setup-local-qwen-vl\.ps1/);
  assert.match(powershell, /Win32_VideoController/);
  assert.match(powershell, /--parallel', '1/);
  assert.match(powershell, /Add-EnvSetting "ANIMAL_VISION_PROVIDER" "local"/);
});
