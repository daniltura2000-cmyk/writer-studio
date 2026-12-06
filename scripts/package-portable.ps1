param(
    [string]$Destination = (Join-Path $PSScriptRoot '..\target\distribution')
)
$ErrorActionPreference = 'Stop'
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$config = Get-Content -LiteralPath (Join-Path $repository 'app\tauri\tauri.conf.json') -Raw | ConvertFrom-Json
$version = $config.version
$output = [IO.Path]::GetFullPath($Destination)
$stage = Join-Path $output "WriterStudio-$version-windows-x64"
New-Item -ItemType Directory -Force (Join-Path $stage 'saves') | Out-Null
Copy-Item -LiteralPath (Join-Path $repository 'target\release\skri-tauri.exe') -Destination (Join-Path $stage 'WriterStudio.exe') -Force
Copy-Item -LiteralPath (Join-Path $repository 'LICENSE') -Destination (Join-Path $stage 'LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $repository 'docs\QUICKSTART.txt') -Destination (Join-Path $stage 'README.txt') -Force
$archive = Join-Path $output "WriterStudio-$version-windows-x64-portable.zip"
Compress-Archive -LiteralPath $stage -DestinationPath $archive -Force
$hash = Get-FileHash -LiteralPath $archive -Algorithm SHA256
"$($hash.Hash.ToLowerInvariant())  $([IO.Path]::GetFileName($archive))" | Set-Content -LiteralPath (Join-Path $output 'SHA256SUMS.txt') -Encoding ascii
Get-Item -LiteralPath $archive
