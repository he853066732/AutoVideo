$ErrorActionPreference = "Stop"
$visionRoot = Join-Path $PSScriptRoot "..\data\animal-vision"
$runtimePython = "C:\Users\chang\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
$python = if (Test-Path -LiteralPath $runtimePython) { $runtimePython } else { "python" }
$venv = Join-Path $visionRoot ".venv"

$internetSettings = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
if ($internetSettings.ProxyEnable -and $internetSettings.ProxyServer) {
  $proxyServer = [string]$internetSettings.ProxyServer
  if ($proxyServer.Contains('=')) {
    $httpsMatch = [regex]::Match($proxyServer, '(?:^|;)https=([^;]+)')
    $httpMatch = [regex]::Match($proxyServer, '(?:^|;)http=([^;]+)')
    $proxyValue = if ($httpsMatch.Success) { $httpsMatch.Groups[1].Value } elseif ($httpMatch.Success) { $httpMatch.Groups[1].Value } else { '' }
  } else {
    $proxyValue = $proxyServer
  }
  if ($proxyValue) {
    if ($proxyValue -notmatch '^https?://') { $proxyValue = "http://$proxyValue" }
    $env:HTTP_PROXY = $proxyValue
    $env:HTTPS_PROXY = $proxyValue
  }
}

if (-not (Test-Path -LiteralPath $venv)) {
  & $python -m venv $venv
}

$venvPython = Join-Path $venv "Scripts\python.exe"
& $venvPython -m pip install --upgrade pip
& $venvPython -m pip install --index-url https://download.pytorch.org/whl/cpu torch
& $venvPython -m pip install --index-url https://download.pytorch.org/whl/cpu torchvision
& $venvPython -m pip install pillow

$modelDirectory = Join-Path $visionRoot "resnet18"
New-Item -ItemType Directory -Force -Path $modelDirectory | Out-Null
$modelFile = "resnet18-f37072fd.pth"
& curl.exe --fail --location --retry 8 --retry-delay 3 --continue-at - --output (Join-Path $modelDirectory $modelFile) "https://download.pytorch.org/models/$modelFile"
if ($LASTEXITCODE -ne 0) { throw "下载本地 ResNet18 模型文件失败：$modelFile" }
