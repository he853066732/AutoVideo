import { ensureDemoData } from "../lib/seed";
import { runScan } from "../lib/pipeline";

ensureDemoData();
const result = await runScan();
console.log(JSON.stringify(result, null, 2));
