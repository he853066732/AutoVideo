param(
  [Parameter(Mandatory = $true)][string]$Url,
  [string]$Cookie = "",
  [string]$UserAgent = "XPTT-Hotspot-Studio/0.1"
)

$ErrorActionPreference = "Stop"
$headers = @{ "User-Agent" = $UserAgent }
if ($Cookie) {
  $headers["Cookie"] = $Cookie
}
$response = Invoke-WebRequest -UseBasicParsing -Uri $Url -Headers $headers -TimeoutSec 25
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::Write($response.Content)
