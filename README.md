# TikTok 视觉选片与自动剪辑

这个项目现在只维护一条流程：自动浏览 TikTok 推荐流，截取三帧证据交给图像模型识别，将命中内容分类写入本地素材库，再从已下载素材中自动生成横版和竖版合辑。

## 流程

1. Playwright 复用 `data/discovery-browser-profiles/tiktok/` 的本机 TikTok 登录会话浏览推荐流。
2. 每条视频保留三帧证据，由 Gemini 或本机兼容 OpenAI Chat Completions 的视觉模型识别。
3. 识别分数、标签、作者、热度、原链接和证据帧写入 SQLite。
4. 在工作台确认素材使用权后，使用 `yt-dlp` 下载并通过 `ffprobe` 校验、SHA-256 去重后入库。
5. 从素材库自动选取 1～5 条，使用 FFmpeg 生成 1920×1080 横版和 1080×1920 竖版。

视觉识别不等于获得素材使用权，因此“识别入候选库”和“下载入素材库”之间保留一次授权确认。

## 启动

需要 Node.js 22.13+、Chrome 或 Edge，以及可用的 `yt-dlp`：

```powershell
npm.cmd install
Copy-Item -LiteralPath .env.example -Destination .env.local
npm.cmd run dev
```

打开 `http://localhost:3000`。首次运行先点击“打开登录浏览器”完成 TikTok 登录或安全验证，然后关闭该浏览器并点击“运行识别”。

## 视觉模型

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

先在网页中至少创建一个 TikTok 推荐流来源并完成需人工处理的登录、授权确认：

```powershell
npm.cmd run pipeline:run
npm.cmd run pipeline:run -- --source <来源ID> --clips 3 --seconds 8
```

`pipeline:run` 会执行到期的推荐流识别，并在素材库数量足够时直接生成合辑。它不会自动声明第三方素材已获授权。

## 数据与产物

- 数据库：`data/hotspot-studio.db`（沿用旧文件名以兼容已有数据）
- 推荐流证据帧：`public/generated/animal/discovery-previews/`
- 下载素材：`data/animal-media/<候选ID>/`
- 自动剪辑：`public/generated/animal/<项目ID>/`

旧 PTT/X、邮件投递、多平台发现和浏览器发布实现已经从代码库物理删除。
