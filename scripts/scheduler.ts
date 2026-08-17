import { ensureDemoData } from "../lib/seed";
import { runEmailAutomationCycle } from "../lib/email-delivery/automation";

const MINUTE = 60_000;
let cycleRunning = false;

async function runCycle() {
  if (cycleRunning) return;
  cycleRunning = true;
  try {
    const result = await runEmailAutomationCycle();
    console.log(`[${new Date().toLocaleString("zh-CN")}] PTT 邮件自动化`, result);
  } catch (error) {
    console.error("PTT 邮件自动化单轮失败", error);
  } finally {
    cycleRunning = false;
  }
}

ensureDemoData();
console.log("拾光台定时任务已启动：PTT 每20分钟扫描、生成横竖成片并投递邮箱；三平台浏览器自动发布已停用。按 Ctrl+C 停止。");
void runCycle();
setInterval(() => void runCycle(), 20 * MINUTE);
