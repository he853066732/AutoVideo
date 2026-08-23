# TikTok 视觉刷流发现与自动合辑设计

## 目标

为已获长期授权的 TikTok 连接增加推荐流发现模式：在受控浏览会话内逐条读取可见视频，截取多帧并按可配置的视觉规则筛选；命中视频在权利门禁后下载，自动定位可剪片段，并在达到段数或结算时间后创建现有横竖版合辑。

## 范围和约束

- 本次将授权连接实现为持久化浏览器会话适配器；后续实验室 API 可替换同一适配器接口。
- 不修改关键词、创作者和 YouTube 发现流程。
- 所有下载和自动合辑仍要求 `owned`、`authorized` 或 `licensed`。
- 仅使用页面中正常可见的视频、链接和截图；授权状态、Cookie 和令牌不写入数据库。
- 默认每次会话最多 80 条、每条采集 3 帧、命中 5 段或到期结算；界面可调整。

## 结构

```text
TikTok feed source -> feed session -> visible feed adapter -> frame evidence
                                              |                    |
                                              +--> normalized observation
                                                           |
                                      configurable visual-rule evaluator
                                                           |
          rights gate -> download -> media sampling / clip selection -> compilation policy
                                                           |
                                             existing renderer + email worker
```

## 数据和状态

新增 `animal_visual_rules`、`animal_feed_sessions`、`animal_video_observations`、`animal_auto_compilation_rules`。候选表记录观察来源、视觉标签、评分和推荐入出点。会话状态为 `running | succeeded | partial | paused | failed`；观察状态为 `observed | matched | rejected | imported`。

视觉规则包含正向标签、排除标签、最低置信度、最少命中帧数。当前本地 ResNet 仍可作为快速猫类过滤器；通用规则分类由可注入的视觉分类器完成，未配置远程模型时使用标签词匹配与本地结果作为可测试的降级方案。

## 自动合辑

自动合辑规则设置目标段数、最少段数、单段目标时长、总时长、每日结算时间和短片降级策略。仅从已下载、权利明确、未被项目使用的命中候选中选择。下载后取推荐证据时间附近的片段；无法定位时使用素材前 6 秒。渲染继续复用既有项目和 FFmpeg 渲染器。

## 验收

1. 创建 TikTok `recommendation` 来源可运行受控会话，持久化会话、观察、证据帧与去重。
2. 三帧中至少两帧满足规则时写入命中候选，排除标签优先拒绝。
3. 合格且授权的已下载候选在达到段数或到点时自动创建项目；不足最少段数不创建空项目。
4. 会话失败可记录并恢复；现有发现、手动下载、渲染及邮件回归通过。
