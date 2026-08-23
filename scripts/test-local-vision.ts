import { classifyLocalEvidenceFrames } from "../lib/animal-video/local-vision";

const framePaths = process.argv.slice(2);
const paths = framePaths.length === 3
  ? framePaths
  : [
      "/generated/animal/feed-evidence/local-e2e-0.png",
      "/generated/animal/feed-evidence/local-e2e-1.png",
      "/generated/animal/feed-evidence/local-e2e-2.png",
    ];

const result = await classifyLocalEvidenceFrames({
  title: "TikTok 测试画面",
  frames: paths.map((path, index) => ({ path, seconds: index })),
});

console.log(JSON.stringify(result));
