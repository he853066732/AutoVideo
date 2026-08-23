$ErrorActionPreference = "Stop"

$modelRoot = Join-Path $PSScriptRoot "..\data\local-models\qwen2.5-vl-7b-q4"
New-Item -ItemType Directory -Force -Path $modelRoot | Out-Null

$env:HTTP_PROXY = $null
$env:HTTPS_PROXY = $null
$env:http_proxy = $null
$env:https_proxy = $null

$files = @(
  @{
    Name = "Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf"
    Url = "https://www.modelscope.cn/models/lmstudio-community/Qwen2.5-VL-7B-Instruct-GGUF/resolve/master/Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf"
  },
  @{
    Name = "mmproj-model-f16.gguf"
    Url = "https://www.modelscope.cn/models/lmstudio-community/Qwen2.5-VL-7B-Instruct-GGUF/resolve/master/mmproj-model-f16.gguf"
  }
)

foreach ($file in $files) {
  $target = Join-Path $modelRoot $file.Name
  & curl.exe --noproxy '*' --fail --location --retry 8 --retry-delay 3 --continue-at - --output $target $file.Url
  if ($LASTEXITCODE -ne 0) { throw "下载本地 Qwen 视觉模型失败：$($file.Name)" }
}
