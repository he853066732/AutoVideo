# TikTok 视觉选片与自动剪辑

这个项目现在只维护一条流程：自动浏览 TikTok 推荐流，截取三帧证据交给图像模型识别，只保留“动物萌宠 / 猫 / 真人实拍”的真实猫视频，排除动画、游戏、影视片段和图文，下载后逐条加入 B站、抖音、小红书和微信视频号发布队列。

## 流程

1. Playwright 复用 `data/discovery-browser-profiles/tiktok/` 的本机 TikTok 登录会话浏览推荐流。
2. 每条视频保留三帧证据，由 Gemini 或本机兼容 OpenAI Chat Completions 的视觉模型识别。
3. 识别分数、标签、作者、热度、原链接和证据帧写入 SQLite。
4. 启动自动流程后，系统只下载符合真实猫白名单的内容，使用 `yt-dlp` 下载，并通过 `ffprobe` 校验、SHA-256 去重后入库；每条成功素材立即为 B站、抖音、小红书和微信视频号分别创建独立发布任务，不再等待凑组或生成合辑。发布任务同时保存原视频地址。发布标题和简介优先忠实翻译原视频文案；原文缺失或只有标签时，由视觉模型根据画面生成中文标题和简介。
5. 只有某一个类型组独立凑齐目标数量后才会剪辑；不同类型不会互相补位。系统使用 FFmpeg 生成 1920×1080 横版和 1080×1920 竖版。

素材统一来自内部镜像站，识别入候选库后无需填写授权说明，可直接下载入素材库。

## 启动

需要 Node.js 22.13+、Chrome 或 Edge，以及可用的 `yt-dlp`。TikTok 当前还需要 `curl-cffi` 提供浏览器请求模拟：

```powershell
py -3.13 -m pip install --upgrade "yt-dlp[default,curl-cffi]"
npm.cmd install
Copy-Item -LiteralPath .env.example -Destination .env.local
npm.cmd run dev
```

打开 `http://localhost:3000`。首次运行先点击“打开登录浏览器”完成 TikTok 登录或安全验证，然后关闭该浏览器并点击“运行识别”。

## 按分类自动点赞

工作台的“按分类自动点赞”可以配置多个分类，用逗号分隔，例如 `动物，猫，自然，动画`。点击“保存配置”，或直接点击“运行识别”（会先保存）。配置保存在来源中，网页和命令行运行均生效；留空保存即可关闭。

每条通过最低热度筛选的视频会先识别，再与模型输出的大类、小类或标签按完整名称匹配，命中任意一项即对当前视频点赞。风险过滤掉的视频不点赞，已有素材不会回溯点赞。已赞视频不会取消赞；无法唯一定位视频、确认按钮状态或验证点赞成功时，会保留分类结果并报告提示，同时停止本轮后续点赞。登录或安全验证仍需人工完成。

视觉大类按核心内容单选：动物萌宠、人物生活、搞笑娱乐、美食、自然风景、运动健身、汽车交通、科技数码、手工创意、游戏动漫、知识科普、影视音乐、商品展示、其他。室内、户外等归入场景标签，真人实拍、动画、游戏画面等归入形式标签；新闻政治和广告归入风险标签。只有模型明确返回 `usable: true` 且风险标签为空的视频才会进入素材库。

## 视觉模型配置

Codex CLI（使用 ChatGPT 登录额度，非 OpenAI API Key）：

```dotenv
ANIMAL_VISION_PROVIDER=codex
CODEX_CLI_PATH=D:/path/to/codex.exe
CODEX_VISION_MODEL=gpt-5.6-luna
```

支持 `gpt-5.6-luna`、`gpt-5.6-terra`、`gpt-5.6-sol`，详见 [模型与额度对比](docs/codex-vision.md)。先执行 `codex login` 选择 ChatGPT 登录；Windows 路径必须指向原生 `.exe`，不接受 `.ps1`、`.cmd` 包装脚本。配置后重启项目。只显式选择 Codex 时调用它，不将百炼审核拒绝的图片自动转交 Codex。

阿里云百炼（中国大陆版）：

```dotenv
ANIMAL_VISION_PROVIDER=dashscope
DASHSCOPE_API_KEY=
DASHSCOPE_VISION_MODEL=qwen3-vl-plus
```

使用北京地域的 Key，通过官方 OpenAI 兼容接口发送最多三帧，关闭思考模式并要求 JSON 分类结果。密钥只写入被 Git 忽略的 `.env.local`，修改后重启服务。调用前请在百炼控制台确认该模型的免费额度并开启“免费额度用完即停”；本项目不能代替控制台设置或保证调用免费。额度或权限错误会直接显示，不自动切换付费模型或重试。

Gemini：

```dotenv
ANIMAL_VISION_PROVIDER=gemini
GEMINI_API_KEY=
GEMINI_VISION_MODEL=gemini-2.5-flash-lite
```

本机模型（例如 LM Studio 中的 Qwen VL）：

```dotenv
ANIMAL_VISION_PROVIDER=local
LOCAL_VISION_BASE_URL=http://127.0.0.1:1234/v1
LOCAL_VISION_MODEL=qwen2.5-vl-7b-q4
LOCAL_VISION_API_KEY=
```

## 命令行自动运行

先在网页中至少创建一个 TikTok 推荐流来源并完成需人工处理的登录：

```powershell
npm.cmd run pipeline:run
npm.cmd run pipeline:run -- --source <来源ID> --clips 3
```

`pipeline:run` 会执行到期的推荐流识别。只有大类为“动物萌宠”、内容为猫、形式明确为“真人实拍”且不含动画等排除形式的视频才会下载；下载成功后按原视频完整内容为四个平台逐条创建发布任务。

## 数据与产物

### 浏览日志

网页提供简略日志列表（每页 20 条、每 5 秒刷新），点击记录打开详情，可查看视频链接、作者、原始文案、截图、点赞状态、处理原因及完整模型分类结果（模型、耗时、分类、标签、风险、置信度、理由和 JSON）。TikTok 文案同时作为标题和简介展示，不额外生成简介。

新一轮浏览会逐条保存日志，包括低热度跳过、模型过滤、识别失败和点赞失败。低热度视频仅留一帧，其余正常识别留三帧；截图使用独立文件名，后续浏览不会覆盖。日志和截图暂不自动清理，会随浏览次数占用磁盘空间。

已有观察记录会自动迁入历史日志；此前未保存的点赞状态、完整模型响应，以及未入库的视频历史无法补回。详情会明确标注缺失信息。

- 数据库：`data/hotspot-studio.db`（沿用旧文件名以兼容已有数据）
- 推荐流证据帧：`public/generated/animal/feed-evidence/`
- 下载素材：`data/animal-media/<候选ID>/`
- 自动剪辑：`public/generated/animal/<项目ID>/`

旧 PTT/X、邮件投递、多平台发现和浏览器发布实现已经从代码库物理删除。
