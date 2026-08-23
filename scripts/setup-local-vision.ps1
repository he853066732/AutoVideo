[CmdletBinding()]
param(
  [switch]$CheckOnly
)

$ErrorActionPreference = "Stop"
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$modelRoot = Join-Path $projectRoot "data\local-models\qwen2.5-vl-7b-q4"
$modelPath = Join-Path $modelRoot "Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf"
$projectionPath = Join-Path $modelRoot "mmproj-model-f16.gguf"
$envFile = Join-Path $projectRoot ".env.local"

function Write-Step([string]$message) {
  Write-Host "`n==> $message" -ForegroundColor Cyan
}

function Get-CommandPath([string]$name) {
  $command = Get-Command $name -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  return $null
}

function Add-ProcessPath([string]$directory) {
  if (-not $directory) { return }
  $entries = $env:Path -split ";"
  if ($entries -notcontains $directory) { $env:Path = "$directory;$env:Path" }
}

function Invoke-WingetInstall([string]$packageId, [string]$label) {
  if ($CheckOnly) { throw "$label is not installed." }
  if (-not (Get-CommandPath "winget.exe")) {
    throw "winget was not found. Install Microsoft App Installer, then run this script again."
  }
  Write-Step "Installing $label"
  & winget.exe install --id $packageId --exact --accept-source-agreements --accept-package-agreements
  if ($LASTEXITCODE -ne 0) { throw "$label installation failed (winget exit code: $LASTEXITCODE)." }
}

function Get-LlamaServerPath {
  $fromPath = Get-CommandPath "llama-server.exe"
  if ($fromPath) { return $fromPath }
  $root = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages"
  $candidate = Get-ChildItem -Path (Join-Path $root "ggml.llamacpp_*\llama-server.exe") -File -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName
  return $candidate
}

function Get-NvidiaVramGiB {
  $nvidiaSmi = Get-CommandPath "nvidia-smi.exe"
  if (-not $nvidiaSmi) { return $null }
  try {
    $memoryMiB = (& $nvidiaSmi --query-gpu=memory.total --format=csv,noheader,nounits 2>$null | Select-Object -First 1).Trim()
    if ($memoryMiB -match '^\d+$') { return [math]::Round(([double]$memoryMiB / 1024), 1) }
  } catch {}
  return $null
}

function Write-GpuCompatibility {
  try {
    $gpus = @(Get-CimInstance -ClassName Win32_VideoController -ErrorAction Stop |
      Where-Object { $_.AdapterRAM -and $_.AdapterRAM -gt 0 } |
      Sort-Object -Property AdapterRAM -Descending)
    if ($gpus.Count -eq 0) {
      Write-Warning "No GPU memory information was reported by Windows. The 7B model may run slowly or not fit in GPU memory."
      return
    }
    $gpu = $gpus[0]
    $windowsMemoryGiB = [math]::Round(([double]$gpu.AdapterRAM / 1GB), 1)
    $nvidiaMemoryGiB = if ($gpu.Name -match "NVIDIA") { Get-NvidiaVramGiB } else { $null }
    $memoryGiB = if ($null -ne $nvidiaMemoryGiB) { $nvidiaMemoryGiB } else { $windowsMemoryGiB }
    $memorySource = if ($null -ne $nvidiaMemoryGiB) { "NVIDIA reports" } else { "Windows reports" }
    Write-Host "Detected GPU: $($gpu.Name) ($memorySource about $memoryGiB GiB VRAM)."
    if ($gpu.Name -match "NVIDIA" -and $memoryGiB -lt 10) {
      Write-Warning "The Qwen2.5-VL 7B 4-bit model may not fit comfortably in this GPU memory. Use a 3B model if startup fails or classification is too slow."
    } elseif ($gpu.Name -notmatch "NVIDIA") {
      Write-Host "Windows VRAM reporting can be imprecise for this GPU. A successful local-service check is the final compatibility test."
    }
  } catch {
    Write-Warning "GPU detection could not be completed. The 7B model needs a capable GPU and sufficient memory."
  }
}

function Test-LocalVisionService {
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:1234/health" -TimeoutSec 3
    return $response.StatusCode -eq 200
  } catch {
    return $false
  }
}

function Add-EnvSetting([string]$name, [string]$value) {
  $contents = if (Test-Path -LiteralPath $envFile) {
    [System.IO.File]::ReadAllText($envFile, [System.Text.UTF8Encoding]::new($false))
  } else {
    ""
  }
  if ($contents -match "(?m)^$([regex]::Escape($name))=") { return }
  $prefix = if ($contents.Length -gt 0 -and -not $contents.EndsWith("`n")) { "`r`n" } else { "" }
  [System.IO.File]::AppendAllText(
    $envFile,
    "$prefix$name=$value`r`n",
    [System.Text.UTF8Encoding]::new($false)
  )
}

function Start-LocalVisionService([string]$llamaServer) {
  $serverArguments = @(
    '-m', $modelPath,
    '--mmproj', $projectionPath,
    '--alias', 'qwen2.5-vl-7b-q4',
    '--host', '127.0.0.1',
    '--port', '1234',
    '-ngl', '999',
    '-c', '4096',
    '--parallel', '1',
    '--image-min-tokens', '512',
    '--image-max-tokens', '512'
  )
  $argumentLine = ($serverArguments | ForEach-Object {
    if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ }
  }) -join ' '
  Start-Process -FilePath $llamaServer -ArgumentList $argumentLine -WindowStyle Hidden | Out-Null
  for ($attempt = 0; $attempt -lt 45; $attempt += 1) {
    Start-Sleep -Seconds 2
    if (Test-LocalVisionService) { return }
  }
  throw "llama-server did not become ready. Check GPU memory, model files, and port 1234."
}

try {
  Write-Step "Checking the Windows local-vision environment"
  Write-GpuCompatibility

  if (-not (Get-CommandPath "node.exe")) {
    Invoke-WingetInstall "OpenJS.NodeJS.LTS" "Node.js 22 LTS"
    Add-ProcessPath "${env:ProgramFiles}\nodejs"
  }
  $nodeVersion = (& node.exe -p "process.versions.node").Trim()
  if ([int]($nodeVersion.Split('.')[0]) -lt 22) { throw "Node.js 22 or newer is required (found $nodeVersion)." }
  if (-not (Get-CommandPath "npm.cmd")) { throw "Node.js is installed but npm.cmd was not found. Reinstall Node.js LTS." }

  if (-not (Get-CommandPath "git.exe")) {
    Invoke-WingetInstall "Git.Git" "Git"
    Add-ProcessPath "${env:ProgramFiles}\Git\cmd"
  }

  $llamaServer = Get-LlamaServerPath
  if (-not $llamaServer) {
    Invoke-WingetInstall "ggml.llamacpp" "llama.cpp"
    $llamaServer = Get-LlamaServerPath
  }
  if (-not $llamaServer) { throw "llama.cpp was installed but llama-server.exe was not found. Reopen the terminal and run this script again." }

  if (-not (Test-Path -LiteralPath (Join-Path $projectRoot "node_modules"))) {
    if ($CheckOnly) { throw "Project Node dependencies are not installed." }
    Write-Step "Installing project Node dependencies"
    Push-Location $projectRoot
    try { & npm.cmd ci } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed (exit code: $LASTEXITCODE)." }
  }

  if (-not (Test-Path -LiteralPath $modelPath) -or -not (Test-Path -LiteralPath $projectionPath)) {
    if ($CheckOnly) { throw "The local Qwen-VL model files are incomplete." }
    Write-Step "Downloading the Qwen2.5-VL-7B 4-bit model"
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "setup-local-qwen-vl.ps1")
    if ($LASTEXITCODE -ne 0) { throw "Model download failed (exit code: $LASTEXITCODE)." }
  }

  if ($CheckOnly) {
    if (-not (Test-LocalVisionService)) { throw "The local-vision service is not running on port 1234." }
    Write-Host "Check passed: Node $nodeVersion, llama.cpp, model files, and local-vision service are ready." -ForegroundColor Green
    exit 0
  }

  Add-EnvSetting "ANIMAL_VISION_PROVIDER" "local"
  Add-EnvSetting "LOCAL_VISION_BASE_URL" "http://127.0.0.1:1234/v1"
  Add-EnvSetting "LOCAL_VISION_MODEL" "qwen2.5-vl-7b-q4"

  if (-not (Test-LocalVisionService)) {
    Write-Step "Starting the local-vision service"
    Start-LocalVisionService $llamaServer
  }
  Write-Host "`nFinished. Start the project to use local recommendation-feed classification." -ForegroundColor Green
  Write-Host "Run scripts\setup-local-vision.bat --check to verify the environment later."
} catch {
  Write-Host "`nSetup did not complete: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
