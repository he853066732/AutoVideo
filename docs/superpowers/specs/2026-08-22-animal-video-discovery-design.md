# 可爱动物视频自动发现与采集设计

## 目标

在现有动物视频“手动粘贴链接 → 权利审核 → 下载 → 剪辑”链路前增加可自动运行的素材发现层。该层覆盖 YouTube、TikTok、抖音和小红书，将候选素材以统一格式写入现有候选池；下载、媒体检测、剪辑和邮件交付继续复用现有动物视频域。

系统目标是自动发现有价值、可追溯的候选链接，不承诺从任意平台或任意公开视频自动得到本地文件。只有权利依据清晰的候选才允许进入现有下载步骤。

## 平台能力边界

| 平台 | 自动发现方式 | 可用官方能力 | 本方案不使用的能力 |
| --- | --- | --- | --- |
| YouTube | YouTube Data API 关键词搜索、频道追更 | `search.list`、公开视频元数据 | 以 API 下载、缓存或保存音视频文件 |
| TikTok | 浏览器会话扫描已配置的关键词/创作者页面 | 授权用户视频元数据读取可作为补充 | 全站搜索 API、任意公开视频下载 API |
| 抖音 | 浏览器会话扫描已配置的关键词/创作者页面 | OAuth、经授权的内容管理能力可作为补充 | 全站搜索 API、任意公开视频下载 API |
| 小红书 | 浏览器会话扫描已配置的关键词/创作者页面 | 分享/发布能力与本需求无关 | 全站搜索、作者视频列表或公开视频下载 API |

YouTube Data API 的 `search.list` 是唯一作为第一方自动发现入口接入的通用搜索 API。YouTube 开发者政策禁止未经书面许可下载、导入、备份、缓存或保存音视频内容；因此下载步骤仍是与发现步骤分开的、仅面向已获权素材的受控操作。

TikTok 的 Display API 面向 OAuth 授权用户的近期视频元数据，不提供通用跨账号搜索。抖音公开资料以 OAuth、内容管理和经授权业务能力为主；小红书公开分享平台以向小红书分享/发布第三方内容为主。以上三者均不作为公众视频下载接口使用。

参考：

- https://developers.google.com/youtube/v3/docs/search/list
- https://developers.google.com/youtube/terms/developer-policies
- https://developers.tiktok.com/docs/en/display-api-overview
- https://open.douyin.com/platform/resource/docs/develop/permission/overall-permission
- https://agora.xiaohongshu.com/doc

## 产品范围

### 第一版包含

1. 管理关键词、允许扫描的平台、来源创作者白名单和扫描频率。
2. YouTube 官方 API 的关键词搜索与频道追更。
3. TikTok、抖音、小红书的浏览器辅助发现：从用户自有且已登录的持久化浏览器会话中读取页面可见的标题、作者、发布时间、封面、分享链接和页面展示的互动信息。
4. 四个平台统一写入动物候选池，按 `(source_platform, external_id)` 幂等去重。
5. 基于文本、白名单、时长及页面展示信息的轻量评分和待审核队列。
6. 只允许明确标记为 `owned`、`authorized` 或 `licensed` 的候选转入现有下载 worker。
7. 定时任务、平台限频、失败分类、任务恢复和可观测日志。

### 明确不包含

- 绕过登录、验证码、DRM、付费墙、地域限制或其他访问控制。
- 截获、调用或逆向未公开平台接口；浏览器模式只解析用户正常可见的页面内容。
- 自动判定第三方素材的版权或“可爱度”。
- 去水印、去作者标识或使下载失败后反复高频重试。
- 对任意公开视频承诺下载成功率。

## 总体架构

```text
发现配置（关键词 / 创作者 / 平台 / 扫描频率）
                    │
                    ▼
           discovery scheduler
                    │
       ┌────────────┴────────────┐
       ▼                         ▼
youtube-api adapter     browser-discovery adapter
       │                    TikTok / 抖音 / 小红书
       └────────────┬────────────┘
                    ▼
         标准化、链接解析、去重、评分
                    ▼
       animal_media_candidates（待审核）
                    ▼
      权利确认 → 既有 download worker → 既有剪辑流程
```

发现模块绝不直接调用下载器。下载 worker 也不知道发现任务的存在，继续只接收已审核候选的规范化 `sourceUrl`。这样当某个平台页面变化或停止支持时，只需暂停该发现适配器，不会影响已入库素材、剪辑项目和其他平台。

## 模块设计

### 1. 来源配置与扫描任务

新增 `animal_discovery_sources`：

- `id`、`platform`、`kind`（`keyword | creator`）、`query_or_url`、`enabled`、`interval_minutes`。
- `priority`、`max_results_per_run`、`last_cursor`、`last_success_at`、`last_error`。
- `requires_browser_session`、`created_at`、`updated_at`。

新增 `animal_discovery_runs`：

- `id`、`source_id`、`status`（`queued | running | succeeded | partial | failed | paused`）。
- `started_at`、`finished_at`、`discovered_count`、`inserted_count`、`duplicate_count`、`last_error`。

调度器每分钟检查到期来源，每个平台同一时刻最多一个任务。默认值：YouTube 60 分钟一次；浏览器发现 240 分钟一次；单次最多读取 20 个结果，单平台完成一次后至少等待 30 秒才发起下一次页面操作。

### 2. 统一发现适配器

定义纯数据接口：

```ts
interface AnimalDiscoveryAdapter {
  discover(source: AnimalDiscoverySource, cursor?: string): Promise<{
    items: DiscoveredAnimalVideo[];
    nextCursor?: string;
  }>;
}
```

`DiscoveredAnimalVideo` 只含来源链接、标题、作者显示名/账号、发布时间、缩略图 URL、时长、互动计数、发现方式和原始页面 URL。适配器不写数据库、不下载、不判定授权。

- `youtube-api`：用 API key 请求 `search.list`，固定 `type=video`、`safeSearch=strict`，按来源配置采用 `date` 或 `relevance` 排序；获取必要详情后保存可识别视频 ID。
- `browser-discovery`：基于现有 Playwright 浏览器会话能力，打开用户配置的站内搜索页或创作者主页，等待页面稳定后读取可见卡片。每个平台只允许使用明确的 CSS/可访问性选择器；选择器失效时任务置为 `paused` 并提示维护，不尝试猜测、拦截网络请求或绕开提示。

浏览器会话配置与现有 `data/browser-profiles/` 隔离，采用 `data/discovery-browser-profiles/<platform>/`。系统不保存账号密码，也不将 Cookie 写入数据库或版本库。

### 3. 标准化、去重和筛选

每个发现项先调用现有 `parseAnimalSourceUrl`。短链接必须在浏览器正常跳转后获取最终 HTTPS 链接；无法解析稳定视频 ID 时使用已有的 URL 哈希兜底键。

系统用 `(platform, externalId)` 去重；已存在候选只更新最后发现时间、可安全刷新字段和发现次数，不覆盖用户填写的作者、权利依据与权利说明。

第一版评分满分 100，只用于审核队列排序，不自动下载：

- 40 分：关键词与标题/标签命中；支持中英双语动物词表。
- 25 分：来源可信度；已授权创作者白名单最高。
- 20 分：时长适配；6 至 45 秒优先，超过 90 秒降权但不拒绝。
- 15 分：新鲜度和页面公开展示的互动量。

涉及暴力、虐待、危险挑战、明确商业推广、未成年人或标题命中风险词的候选直接标记 `discovery_rejected`，保留最小审计信息但不出现在制作待审队列。

### 4. 审核与授权

自动发现的候选初始状态为 `discovered_pending`，与用户手动导入的 `review_pending` 在界面中统一显示为“待审核”，但展示发现来源、评分和原页面。

审核人必须填写或确认原作者及以下之一：`owned`、`authorized`、`licensed`。系统要求上传或粘贴授权凭据的位置/说明；仅 `unknown` 不得下载。若作者直接交付原始文件，则可以创建 `author_delivery` 资产并跳过网络下载，但同样需要权利依据。

### 5. 下载与降级策略

保留现有 `yt-dlp` 下载器作为“已获权 URL 获取器”，不把它包装为官方 API：

1. 审核通过后调用既有 `downloadAnimalCandidate`。
2. 成功后执行既有媒体检测、SHA-256 去重和剪辑流程。
3. 因账号登录、验证码、平台不支持、私密设置、下载器变化或平台拒绝访问失败时，候选状态变为 `download_action_required`，显示精简错误、原始来源链接和“要求作者交付原文件”的下一步建议。
4. 仅允许人工处理访问权限后手动重试；自动任务不重试这类错误。

这是四平台共同可用的降级路径：发现可以自动化，取得可编辑原文件依赖授权和平台实际支持，平台下载失败不会阻塞授权作者用原文件交付。

### 6. 界面

制作中心的“可爱动物”区域新增“自动发现”标签页：

- 来源管理：平台、关键词或创作者页、启用状态、扫描频率、最近一次结果。
- 扫描概览：各平台会话状态、下次运行时间、最近失败原因、立即扫描按钮。
- 审核队列：封面、标题、作者、平台、发现方式、评分、来源链接、权利依据和操作。
- 失败队列：区分“发现维护”“需要登录”“下载需人工处理”和“内容不合规”。

当前手动链接导入和现有下载/剪辑项目页保持不变。

## 状态与错误处理

发现状态独立于既有下载状态：

```text
queued → running → succeeded / partial / failed / paused
```

- `paused`：浏览器未登录、页面结构变动、平台明确限制或管理员手动暂停；不会自动重试。
- `failed`：网络超时、临时服务错误；使用指数退避，最多 3 次。
- `partial`：本批部分结果解析失败；成功结果仍入库，并保存失败摘要。
- 429、平台反自动化页面、验证码：立即暂停该平台来源 24 小时，等待人工恢复。

所有日志不得记录 Cookie、授权码、请求头或完整的下载器命令行。

## 数据迁移与兼容性

现有 `animal_media_candidates` 增加可空字段：`discovery_source_id`、`discovery_method`、`discovery_score`、`thumbnail_url`、`published_at`、`last_discovered_at`、`discovery_count`、`discovery_status`。现有手动候选字段均保持可用，默认 `discovery_method = manual`。

新增表采用 `CREATE TABLE IF NOT EXISTS`，字段迁移用既有 SQLite `PRAGMA table_info` + `ALTER TABLE ADD COLUMN` 模式。动物剪辑、下载、邮件投递表与现有 PTT 流程不改动。

## 测试与验收

1. YouTube 适配器：关键词、分页、配额/失败、URL 标准化。
2. 浏览器适配器：每平台用固定 HTML fixture 测试卡片解析、短链接跳转、页面变动暂停和不可见内容不入库。
3. 仓储：来源调度、幂等导入、手动字段不被发现刷新覆盖、重复计数和状态迁移。
4. 调度：限频、单平台互斥、指数退避、429/验证码暂停、恢复后续跑。
5. 权利门禁：自动发现候选在授权前不能下载；下载失败后转人工处理且不自动重试。
6. 回归：现有动物链接导入、下载、渲染、邮件测试，以及 `npm test`、`npm run lint`、`npm run build`。

## 实施顺序

1. 数据模型、发现仓储、配置 API 与管理界面骨架。
2. YouTube 官方搜索适配器和调度 worker。
3. 统一候选归并、评分、审核队列与可观测日志。
4. 通用浏览器发现框架和一个平台解析器；其余两个平台逐个接入，避免共享选择器导致回归。
5. 下载失败的人工处理状态、作者原文件交付入口和端到端回归。

该顺序保证第一阶段即能以官方接口稳定发现 YouTube 候选；其余平台因登录态或页面变化受影响时，始终有手动链接与授权原文件交付两个可用后备入口。
