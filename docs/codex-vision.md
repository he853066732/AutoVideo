# Codex 视觉分类

项目通过官方 `codex exec --image --output-schema` 接口分类一条视频的最多三帧截图，使用已有 ChatGPT 登录。不会提取登录令牌去调用私有接口，不使用 OpenAI API Key，不自动购买额度或切换付费 API。

## 模型选择（2026-08-28 核实）

以下是官方定位与 Codex credits 费率，不是本项目准确率排行榜。单条视频的速度和正确率需要用自己的截图集评估，不能保证任何模型“必定识别正确”。

| 配置值 | 定位与建议 | 每百万输入 tokens | 每百万缓存输入 tokens | 每百万输出 tokens |
| --- | --- | --- | --- | --- |
| `gpt-5.6-luna` | 快速、批量分类；建议先试 | 5 credits | 0.5 credits | 30 credits |
| `gpt-5.6-terra` | 平衡能力与消耗；复杂场景对比候选 | 50 credits | 5 credits | 300 credits |
| `gpt-5.6-sol` | 旗舰；用于要求更高的样本对比 | 100 credits | 10 credits | 500 credits |

费率来自 [Codex 官方价格表](https://learn.chatgpt.com/docs/pricing)，能力定位来自 [官方模型页](https://learn.chatgpt.com/docs/models)。Sol 当前为促销费率，官方注明至少持续至 2026-11-21。同等 token 数下 Terra 约为 Luna 的 10 倍，Sol 输入约 20 倍、输出约 16.7 倍；不同模型实际 token 数可能不同。

套餐内用量与额外 credits 不等于 API 美元账单，也不能按调用次数简单换算。图片、系统提示、推理和输出都会影响用量。现有额度耗尽后如账户可使用额外 credits，可能继续消耗这些 credits；本项目没有读取账户余额或设置预算的功能。请在 Codex 用量面板检查。这里不启用 Fast 模式。

GPT-5.4 与 GPT-5.4 mini 将于 2026-08-31 退出 ChatGPT 登录的 Codex，不推荐为新接入选用。可用模型以当前账号权限为准。

## 本机小样本验证

2026-08-28 使用 `gpt-5.6-luna`、low 推理强度，对已有 `#CapCut` 视频的三帧截图进行了真实调用，约 16.0 秒完成（含登录状态检查和 CLI 启动）。结果为人物 / 自拍视频，标签含耳机、墨镜、室内等，返回有效 JSON。此验证未下载、入库或点赞，也不是准确率测试集。Terra、Sol 尚未对相同样本实测，不能据此承诺各模型速度或准确率。

## 配置方式

在 `.env.local` 设置 `CODEX_CLI_PATH` 为原生 CLI 可执行文件路径，`CODEX_VISION_MODEL` 为上表之一。选择 `ANIMAL_VISION_PROVIDER=codex` 后重启服务。保留 `dashscope` 可继续使用百炼。

## 运行边界

- 每条独立任务，低推理强度、只读沙箱、禁用 shell 与网页搜索，忽略用户配置中的 MCP 等集成，在临时目录处理图片，不把项目密钥传入子进程。
- 临时目录只包含本次截图、JSON schema 和结果文件，结束后删除；不改全局 Codex 配置，也不保存 CLI 会话历史。
- 检查 CLI 必须为 ChatGPT 登录，并强制使用该登录方式；120 秒超时，错误不自动重试，也不自动回退到其他供应商。
- 使用结构化 JSON 校验；不确定或拒绝的结果不进入候选库。仍遵守模型自身的安全限制。
- 只负责分类。素材使用权确认、下载和剪辑流程不变。

接口依据：[官方非交互模式](https://learn.chatgpt.com/docs/non-interactive-mode)、[官方配置参考](https://learn.chatgpt.com/docs/config-file/config-reference)。
