$ErrorActionPreference = "Stop"

$project = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist = Join-Path $project "dist"
$manifestPath = Join-Path $project "manifest.json"
$manifest = Get-Content -Raw -Encoding UTF8 -LiteralPath $manifestPath | ConvertFrom-Json
$version = $manifest.version
$pluginID = $manifest.applications.zotero.id
$xpiName = "elsevier-fulltext-$version.xpi"
$xpi = Join-Path $dist $xpiName
$updatesPath = Join-Path $project "updates.json"

New-Item -ItemType Directory -Force -Path $dist | Out-Null
Remove-Item -LiteralPath $xpi -Force -ErrorAction SilentlyContinue

Push-Location $project
try {
  & zip.exe -q -r $xpi manifest.json bootstrap.js prefs.js chrome LICENSE
  if ($LASTEXITCODE -ne 0) {
    throw "zip.exe failed with exit code $LASTEXITCODE"
  }
}
finally {
  Pop-Location
}

$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $xpi).Hash.ToLowerInvariant()
$updateLink = "https://github.com/Ching-Chiang/zotero-elsevier-fulltext/releases/download/v$version/$xpiName"
$updates = @{
  addons = @{
    $pluginID = @{
      updates = @(
        @{
          version = $version
          update_link = $updateLink
          update_hash = "sha256:$hash"
          applications = @{
            zotero = @{
              strict_min_version = $manifest.applications.zotero.strict_min_version
              strict_max_version = $manifest.applications.zotero.strict_max_version
            }
          }
        }
      )
    }
  }
}
$updatesJSON = $updates | ConvertTo-Json -Depth 8
[IO.File]::WriteAllText($updatesPath, $updatesJSON + [Environment]::NewLine, (New-Object Text.UTF8Encoding($false)))

Write-Output $xpi
