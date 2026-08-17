import { resetDemoData } from "../lib/seed";

const inserted = resetDemoData();
console.log(`已写入 ${inserted} 条演示候选。`);
