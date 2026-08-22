# 可爱动物视频制作与发布 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在保留 PTT 自动流程的同时，增加四平台动物视频链接导入、授权下载、多片段横竖剪辑和邮件发布，并把工作台分成制作中心与发布中心。

**Architecture:** 现有 PTT `Candidate` 和数据库表不改语义；新增 `lib/animal-video/` 独立域与四张 SQLite 表。动物制作域通过本地文件路径输出成片，邮件域只消费已渲染项目；工作台用独立动物快照 API 聚合展示，不把动物字段塞进现有 PTT 类型。

**Tech Stack:** TypeScript 5.9、Node.js 22 `node:sqlite`/`child_process`、Next.js 16.3 App Router、React 19、FFmpeg、ffprobe-static、yt-dlp、Nodemailer、Node test runner。

**Spec:** `docs/superpowers/specs/2026-08-22-animal-video-production-design.md`

## Global Constraints

- 只接受 `youtube | tiktok | douyin | xiaohongshu` 四个平台的 HTTPS 分享链接。
- `rightsBasis=unknown` 的候选不能批准、下载或进入剪辑项目。
- 下载和媒体命令必须使用参数数组且 `shell: false`，不能拼接 shell 字符串。
- 每个项目一到五段；每段至少一秒；总时长不超过 60 秒。
- 横版固定 1920×1080，竖版固定 1080×1920；画面等比缩放，不拉伸。
- 新文本文件使用 UTF-8 无 BOM；不得提交 cookies、SMTP 授权码或下载素材。
- 现有 PTT 扫描、渲染和自动邮件行为保持不变。

---

### Task 1: Animal domain types and source URL parser

**Files:**
- Create: `lib/animal-video/types.ts`
- Create: `lib/animal-video/source-url.ts`
- Test: `tests/animal-source-url.test.ts`

**Interfaces:**
- Produces: `AnimalSourcePlatform`, `AnimalRightsBasis`, `AnimalMediaCandidateStatus`, `AnimalEditProjectStatus`, `parseAnimalSourceUrl(sourceUrl: string): ParsedAnimalSourceUrl`。
- `ParsedAnimalSourceUrl` contains `platform`, `externalId`, `normalizedUrl`。

- [ ] **Step 1: Write failing URL parser tests**

```ts
test("识别四个平台的标准链接和短链接", () => {
  assert.equal(parseAnimalSourceUrl("https://youtu.be/abc_DEF-12").platform, "youtube");
  assert.equal(parseAnimalSourceUrl("https://www.tiktok.com/@cat/video/741234567890").externalId, "741234567890");
  assert.equal(parseAnimalSourceUrl("https://v.douyin.com/AbCdE12/").platform, "douyin");
  assert.equal(parseAnimalSourceUrl("https://xhslink.com/a/AbCdE12").platform, "xiaohongshu");
});

test("拒绝非 HTTPS、主机后缀欺骗和不支持平台", () => {
  assert.throws(() => parseAnimalSourceUrl("http://youtube.com/watch?v=abc"), /HTTPS/);
  assert.throws(() => parseAnimalSourceUrl("https://youtube.com.evil.example/watch?v=abc"), /支持/);
  assert.throws(() => parseAnimalSourceUrl("https://example.com/cat.mp4"), /支持/);
});
```

- [ ] **Step 2: Verify RED**

Run: `node --import tsx --test tests/animal-source-url.test.ts`

Expected: FAIL because `lib/animal-video/source-url.ts` does not exist.

- [ ] **Step 3: Implement types and strict URL parsing**

Use `new URL()`, exact hostname sets, platform-specific ID extraction, and SHA-256 of normalized URL when a short link has no stable content ID. Remove fragments and known tracking parameters before hashing.

- [ ] **Step 4: Verify GREEN**

Run: `node --import tsx --test tests/animal-source-url.test.ts`

Expected: all URL tests PASS.

- [ ] **Step 5: Commit**

```powershell
git add -- lib/animal-video/types.ts lib/animal-video/source-url.ts tests/animal-source-url.test.ts
git commit -m "feat: validate animal video source links"
```

### Task 2: SQLite repository and workflow invariants

**Files:**
- Modify: `lib/database.ts`
- Create: `lib/animal-video/repository.ts`
- Test: `tests/animal-video-database.test.ts`

**Interfaces:**
- Consumes: Task 1 types and `parseAnimalSourceUrl`.
- Produces: `importAnimalCandidate`, `reviewAnimalCandidate`, `getAnimalCandidate`, `listAnimalCandidates`, `recordAnimalAsset`, `createAnimalEditProject`, `getAnimalEditProject`, `listAnimalEditProjects`, `updateAnimalEditProject`, `queueAnimalEmailDelivery`, `claimNextAnimalEmailDelivery`, `updateAnimalEmailDelivery`, `getAnimalDashboardSnapshot`.

- [ ] **Step 1: Write failing repository tests**

Create a temporary database with `HOTSPOT_DATABASE_PATH`. Assert:

```ts
const sameInput = {
  sourceUrl: "https://youtu.be/abc123",
  title: "小猫第一次看雪",
  creatorName: "Cat Home",
  rightsBasis: "authorized" as const,
  rightsNote: "作者邮件授权",
};
const first = importAnimalCandidate(sameInput);
const again = importAnimalCandidate(sameInput);
assert.equal(first.candidate.id, again.candidate.id);
assert.equal(again.inserted, false);
reviewAnimalCandidate(first.candidate.id, "approve");
assert.equal(getAnimalCandidate(first.candidate.id)?.status, "approved");
```

Also assert that unknown rights cannot be approved, duplicate SHA-256 is rejected, project item bounds are validated, and one project can only have one email task.

- [ ] **Step 2: Verify RED**

Run: `node --import tsx --test tests/animal-video-database.test.ts`

Expected: FAIL because repository exports do not exist.

- [ ] **Step 3: Add tables and repository mappings**

Add `CREATE TABLE IF NOT EXISTS` statements from the spec to `initialize()`. Implement repository functions with parameterized SQL, UUIDs, ISO timestamps and transactions for project plus items. Store local paths relative to project root and reject paths resolving outside `data/animal-media` or `public/generated/animal`.

- [ ] **Step 4: Verify GREEN**

Run: `node --import tsx --test tests/animal-video-database.test.ts`

Expected: repository tests PASS.

- [ ] **Step 5: Run database regressions**

Run: `node --import tsx --test tests/source-policy-database.test.ts tests/email-delivery-database.test.ts tests/publication-database.test.ts`

Expected: existing database tests PASS.

- [ ] **Step 6: Commit**

```powershell
git add -- lib/database.ts lib/animal-video/repository.ts tests/animal-video-database.test.ts
git commit -m "feat: persist animal media production jobs"
```

### Task 3: Downloader, ffprobe and download workflow

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `lib/animal-video/command.ts`
- Create: `lib/animal-video/downloader.ts`
- Create: `lib/animal-video/media-probe.ts`
- Create: `lib/animal-video/download-worker.ts`
- Test: `tests/animal-video-downloader.test.ts`
- Test: `tests/animal-media-probe.test.ts`
- Test: `tests/animal-download-worker.test.ts`

**Interfaces:**
- Consumes: approved candidates and repository asset functions.
- Produces: `runCommand`, `downloadAnimalSource`, `probeMedia`, `sha256File`, `downloadAnimalCandidate`.

- [ ] **Step 1: Read the test quality reference**

Read `C:\Users\chang\.codex\plugins\cache\openai-curated-remote\superpowers\6.3.0\skills\test-driven-development\writing-good-tests.md` completely before adding tests.

- [ ] **Step 2: Write failing command/downloader/probe tests**

Assert that downloader arguments include `--no-playlist`, a controlled output template and the URL as one array element; assert `shell` is never enabled. Feed deterministic ffprobe JSON to `parseProbeOutput` and assert duration, dimensions and audio detection. Assert missing video streams throw `未检测到视频流`.

- [ ] **Step 3: Verify RED**

Run: `node --import tsx --test tests/animal-video-downloader.test.ts tests/animal-media-probe.test.ts`

Expected: FAIL because production modules do not exist.

- [ ] **Step 4: Install static ffprobe and implement adapters**

Run: `npm.cmd install ffprobe-static@3.1.0`

Implement `runCommand` with `spawn(command, args, { shell: false })`, bounded stdout/stderr collection and clear `ENOENT` errors. Default downloader is `MEDIA_DOWNLOADER_PATH || "yt-dlp"`; default ffprobe path comes from `ffprobe-static`. Resolve cookies only from `MEDIA_DOWNLOADER_COOKIES_PATH` and never include cookie contents in errors.

- [ ] **Step 5: Verify downloader/probe GREEN**

Run: `node --import tsx --test tests/animal-video-downloader.test.ts tests/animal-media-probe.test.ts`

Expected: tests PASS.

- [ ] **Step 6: Write failing download-worker tests**

Inject fake download and probe functions. Assert only `approved` or retryable `failed` candidates can download, success records the asset and marks `downloaded`, failure marks `failed`, and a duplicate SHA removes the new duplicate file.

- [ ] **Step 7: Verify RED, implement worker, verify GREEN**

Run before implementation: `node --import tsx --test tests/animal-download-worker.test.ts`

Expected: FAIL because `downloadAnimalCandidate` does not exist.

Implement the worker, then run the same command and expect PASS.

- [ ] **Step 8: Commit**

```powershell
git add -- package.json package-lock.json lib/animal-video/command.ts lib/animal-video/downloader.ts lib/animal-video/media-probe.ts lib/animal-video/download-worker.ts tests/animal-video-downloader.test.ts tests/animal-media-probe.test.ts tests/animal-download-worker.test.ts
git commit -m "feat: download and inspect authorized animal media"
```

### Task 4: Deterministic multi-clip renderer

**Files:**
- Create: `lib/animal-video/render-plan.ts`
- Create: `lib/animal-video/renderer.ts`
- Test: `tests/animal-render-plan.test.ts`
- Test: `tests/animal-renderer.test.ts`

**Interfaces:**
- Consumes: stored edit projects, items and assets.
- Produces: `buildAnimalRenderPlan(project, orientation)`, `renderAnimalProject(projectId, dependencies?)`.

- [ ] **Step 1: Write failing render-plan tests**

For mixed landscape/portrait inputs, assert both orientations use `split`, background scale/crop/blur, foreground aspect-preserving scale and overlay. Assert inputs with audio use `loudnorm`; inputs without audio use `anullsrc`; assert concat count equals item count and output is H.264/AAC at 30fps.

- [ ] **Step 2: Verify RED**

Run: `node --import tsx --test tests/animal-render-plan.test.ts`

Expected: FAIL because render-plan module does not exist.

- [ ] **Step 3: Implement pure plan builder and verify GREEN**

Run: `node --import tsx --test tests/animal-render-plan.test.ts`

Expected: render-plan tests PASS.

- [ ] **Step 4: Write failing renderer orchestration tests**

Inject a command runner and temporary output root. Assert the worker sets `rendering`, runs portrait and landscape encodes, extracts two covers, writes UTF-8 `sources.json`, records public paths and sets `rendered`. Assert command failure sets project `failed` without deleting source assets.

- [ ] **Step 5: Verify RED, implement renderer, verify GREEN**

Run before implementation: `node --import tsx --test tests/animal-renderer.test.ts`

Expected: FAIL because renderer module does not exist.

Implement with `ffmpeg-static`, then run the same test and expect PASS.

- [ ] **Step 6: Commit**

```powershell
git add -- lib/animal-video/render-plan.ts lib/animal-video/renderer.ts tests/animal-render-plan.test.ts tests/animal-renderer.test.ts
git commit -m "feat: render animal video compilations"
```

### Task 5: Animal email packages and partial retry worker

**Files:**
- Create: `lib/animal-video/email.ts`
- Create: `lib/animal-video/email-worker.ts`
- Test: `tests/animal-email.test.ts`
- Test: `tests/animal-email-worker.test.ts`

**Interfaces:**
- Consumes: rendered projects, source manifest and existing `EmailDeliveryConfig`.
- Produces: `buildAnimalEmailMessages`, `sendAnimalProjectEmail`, `runAnimalEmailDeliveryOnce`.

- [ ] **Step 1: Write failing message tests**

Assert two messages are generated. Landscape attaches landscape MP4, landscape cover and `sources.json`; portrait uses the portrait equivalents. Subjects identify animal compilation and orientation. Attachment-size validation uses the existing configured maximum.

- [ ] **Step 2: Verify RED, implement message builder, verify GREEN**

Run before implementation: `node --import tsx --test tests/animal-email.test.ts`

Expected: FAIL because email module does not exist.

Implement, run again, expect PASS.

- [ ] **Step 3: Write failing partial retry tests**

Queue a rendered project. Inject a sender that succeeds landscape and fails portrait. Assert first message ID is stored; next run sends only portrait; final project state is `emailed`.

- [ ] **Step 4: Verify RED, implement worker, verify GREEN**

Run before implementation: `node --import tsx --test tests/animal-email-worker.test.ts`

Expected: FAIL because worker does not exist.

Implement and rerun; expect PASS.

- [ ] **Step 5: Commit**

```powershell
git add -- lib/animal-video/email.ts lib/animal-video/email-worker.ts tests/animal-email.test.ts tests/animal-email-worker.test.ts
git commit -m "feat: email animal video deliverables"
```

### Task 6: Next.js route handlers

**Files:**
- Create: `app/api/animal-videos/route.ts`
- Create: `app/api/animal-videos/[id]/review/route.ts`
- Create: `app/api/animal-videos/[id]/download/route.ts`
- Create: `app/api/animal-projects/route.ts`
- Create: `app/api/animal-projects/[id]/render/route.ts`
- Create: `app/api/animal-projects/[id]/email/route.ts`
- Test: `tests/animal-api-validation.test.ts`

**Interfaces:**
- Consumes: repository, download worker, renderer and email worker.
- Produces: JSON route contracts consumed by `AnimalVideoStudio`.

- [ ] **Step 1: Read relevant Next.js 16 guides**

Read `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` and `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` completely before writing route code.

- [ ] **Step 2: Write failing request validation tests**

Extract JSON validation helpers into each route's imported domain function rather than testing Next internals. Assert invalid URL/input gives a domain validation error, unknown IDs map to 404, rights/status conflicts map to 409, and valid project items preserve numeric in/out points.

- [ ] **Step 3: Verify RED**

Run: `node --import tsx --test tests/animal-api-validation.test.ts`

Expected: FAIL because request contracts do not exist.

- [ ] **Step 4: Implement route handlers**

Use awaited `context.params`, `runtime = "nodejs"`, `maxDuration = 360` for download/render/email, and consistent `{ error }` JSON. `GET /api/animal-videos` returns the complete animal snapshot; project GET is included in `/api/animal-projects`.

- [ ] **Step 5: Verify GREEN and build types**

Run: `node --import tsx --test tests/animal-api-validation.test.ts`

Expected: validation tests PASS.

Run: `npx.cmd tsc --noEmit`

Expected: exit 0.

- [ ] **Step 6: Commit**

```powershell
git add -- app/api/animal-videos app/api/animal-projects tests/animal-api-validation.test.ts
git commit -m "feat: expose animal production APIs"
```

### Task 7: Production/publishing workbench and operator docs

**Files:**
- Create: `components/animal-video-studio.tsx`
- Modify: `components/studio-dashboard.tsx`
- Modify: `app/globals.css`
- Modify: `app/layout.tsx`
- Modify: `.env.example`
- Modify: `.gitignore`
- Modify: `README.md`
- Test: `tests/animal-ui.test.ts`

**Interfaces:**
- Consumes: Task 6 routes and animal types.
- Produces: top-level `production | publishing` workbench switch and animal production/publishing panels.

- [ ] **Step 1: Write failing UI rendering tests**

Use `react-dom/server` to render the real `AnimalVideoStudio` with a literal empty snapshot. In production mode, assert the rendered HTML exposes the import form, all four source labels, rights options and clip controls. In publishing mode, pass one rendered project and assert its real video links and email action are rendered.

- [ ] **Step 2: Verify RED**

Run: `node --import tsx --test tests/animal-ui.test.ts`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement client workbench**

Add `AnimalVideoStudio` with JSON request helpers, import form, status actions, downloaded-candidate selection, numeric segment inputs, project creation/render controls and publishing cards. Move the existing PTT publication panel under the top-level publishing view without changing its actions.

- [ ] **Step 4: Verify UI GREEN**

Run: `node --import tsx --test tests/animal-ui.test.ts`

Expected: PASS.

- [ ] **Step 5: Document setup and ignored artifacts**

Add `data/animal-media/` to `.gitignore`; document `yt-dlp` installation, supported URL workflow, rights gate, `MEDIA_DOWNLOADER_PATH`, `MEDIA_DOWNLOADER_COOKIES_PATH` and failure recovery. Update metadata so the application is no longer described as PTT-only.

- [ ] **Step 6: Run complete verification**

Run: `npm.cmd test`

Expected: all tests PASS, 0 failures.

Run: `npm.cmd run lint`

Expected: exit 0 with no ESLint errors.

Run: `npm.cmd run build`

Expected: Next.js production build exits 0.

Run: `git diff --check`

Expected: no output.

- [ ] **Step 7: Verify UTF-8 and repository status**

Explicitly read new Chinese files with `Get-Content -Raw -Encoding UTF8`, inspect first bytes for no BOM, and review `git diff --stat` plus `git status --short`. Confirm `.env.local`, cookies and downloaded media are not staged.

- [ ] **Step 8: Commit**

```powershell
git add -- components/animal-video-studio.tsx components/studio-dashboard.tsx app/globals.css app/layout.tsx .env.example .gitignore README.md tests/animal-ui.test.ts
git commit -m "feat: add animal video production workbench"
```
