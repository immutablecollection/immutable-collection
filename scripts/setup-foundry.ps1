$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$toolRoot = Join-Path $projectRoot '.tools'
$foundryRoot = Join-Path $toolRoot 'foundry'
$forgePath = Join-Path $foundryRoot 'forge.exe'
$version = 'v1.7.1'
$expectedSha256 = '6d41121b4bbb809845821c903619cfee75ed364f2bdc58a6787c9b0454114537'
$zipPath = Join-Path $toolRoot "foundry-$version.zip"
$downloadUrl = "https://github.com/foundry-rs/foundry/releases/download/$version/foundry_${version}_win32_amd64.zip"

New-Item -ItemType Directory -Path $foundryRoot -Force | Out-Null
if (-not (Test-Path -LiteralPath $forgePath)) {
    Invoke-WebRequest -Uri $downloadUrl -OutFile $zipPath
    $actualSha256 = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualSha256 -ne $expectedSha256) {
        throw "Foundry archive SHA-256 mismatch: $actualSha256"
    }
    Expand-Archive -LiteralPath $zipPath -DestinationPath $foundryRoot -Force
}

$forgeStdRoot = Join-Path $toolRoot 'forge-std'
if (-not (Test-Path -LiteralPath $forgeStdRoot)) {
    git clone --depth 1 https://github.com/foundry-rs/forge-std.git $forgeStdRoot
}

& $forgePath --version
Write-Output "forge-std commit: $(git -C $forgeStdRoot rev-parse HEAD)"

