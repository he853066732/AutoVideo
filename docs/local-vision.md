# 本地视觉分类

默认本地模型为 Qwen2.5-VL-7B-Instruct 的 `Q4_K_M` GGUF 量化版（模型文件约 4.7GB，另需视觉投影文件）。建议 16GB 及以上显存，单次处理一条视频的三帧证据图像，避免并发批处理。8GB 显存设备应改用 Qwen2.5-VL-3B-Instruct 的 4-bit 量化模型。

## 下载与启动本地服务

在新 Windows 电脑上，直接双击 `scripts\setup-local-vision.bat`。它会检查并按需安装 Node.js 22、Git、llama.cpp、项目依赖和 Qwen-VL 模型，补齐未配置的本地视觉环境变量，并以单并发方式启动本地服务。

若只想检查环境而不安装或改动任何配置，运行：

```bat
scripts\setup-local-vision.bat --check
```

也可手动完成下面的步骤：

1. 在 Windows 上执行 `powershell -ExecutionPolicy Bypass -File scripts/setup-local-qwen-vl.ps1` 从 ModelScope 直连下载模型和视觉投影文件，支持断点续传且不使用系统代理。
2. 使用 `llama-server` 启动 OpenAI-compatible 服务：

```powershell
llama-server -m data/local-models/qwen2.5-vl-7b-q4/Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf --mmproj data/local-models/qwen2.5-vl-7b-q4/mmproj-model-f16.gguf --alias qwen2.5-vl-7b-q4 --host 127.0.0.1 --port 1234 -ngl 999 -c 4096 --parallel 1 --image-min-tokens 512 --image-max-tokens 512
```

推荐流分类应保持单并发。多槽位会让被浏览器请求中断的旧生成继续占用模型，后续视频只能排队等待。

也可使用 LM Studio 加载同一组 GGUF 文件并启动本机服务。

3. 在 `.env.local` 写入：

```env
ANIMAL_VISION_PROVIDER=local
LOCAL_VISION_BASE_URL=http://127.0.0.1:1234/v1
LOCAL_VISION_MODEL=qwen2.5-vl-7b-q4
```

4. 重启开发服务或发现 worker。

若将 `ANIMAL_VISION_PROVIDER` 改回 `gemini`，推荐流会立即改用 Gemini 配置，不需要删除本地模型。

本地服务地址被限制为 `localhost`、`127.0.0.1` 或 `::1`，避免证据帧被发送到其他网络地址。
