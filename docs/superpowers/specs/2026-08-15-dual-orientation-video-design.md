# PTT 横竖双母版设计

## 目标

每条 PTT 候选一次生成两份完整视频：B站使用 1920×1080 横屏母版；抖音和微信视频号共同使用 1080×1920 竖屏母版。竖屏必须从结构化标题、正文和评论重新排版，禁止通过裁切横屏画面获得。

## 方案选择

- 拒绝中心裁切：会丢失左右内容。
- 拒绝把完整横屏缩到竖屏中央：虽然不丢内容，但正文占屏过小。
- 采用双母版重新渲染：共享同一份内容、打码规则、BGM、页面时长和评论顺序，各自按画布尺寸排版。

## 数据与文件

- 横屏：`public/generated/<id>/video.mp4`、`poster.png`、`comments/`。
- 竖屏：`public/generated/<id>/video-vertical.mp4`、`poster-vertical.png`、`comments-vertical/`。
- 候选记录新增 `verticalVideoPath` 和 `verticalScreenshotPath`，旧数据库通过增量迁移兼容。
- 上传包新增 `video-vertical.mp4` 和 `cover-vertical.png`。

## 发布映射

- `bilibili`：`video.mp4`、`cover.png`。
- `douyin`：`video-vertical.mp4`、`cover-vertical.png`。
- `wechat_channels`：与抖音使用完全相同的竖屏文件。

## 不裁切保证

每个方向的 HTML 使用自己的固定画布和响应式字号。原帖页面渲染后检查 `scrollHeight <= clientHeight`；若溢出则逐级缩小字号，直到全部内容位于画布内。评论沿用最多 100 条和分页机制，竖屏页面不会裁切横屏截图。

## 兼容与失败处理

旧候选没有竖屏路径时，工作台显示“补生成横竖双版”，不允许直接创建新发布包。任何一个母版生成失败，候选状态恢复为可重新生成；只有两份视频都完成才标记 `rendered`。

## 验证

- 单元测试锁定平台到视频文件的映射。
- HTML 测试锁定横竖画布尺寸和 portrait 布局标记。
- 上传包测试锁定四个媒体文件均存在。
- 使用 FFprobe 验证横屏 1920×1080、竖屏 1080×1920。
