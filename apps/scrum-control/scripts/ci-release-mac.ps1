#requires -Version 5.1
<#
.SYNOPSIS
    Adds the macOS files to a draft release of Scrum Control and publishes it. Run by CI on a Mac.
.DESCRIPTION
    The second half of a release. ci-release.ps1 (Windows) has bumped the version, pushed the
    commit and the tag scrum-control-v<version>, and created the GitHub release as a DRAFT with
    the Windows installer. This script runs on a Mac, in a checkout of that tag:

    1. `npm run package:mac` builds, in one electron-builder run, the dmg and the zip for arm64
       and for x64, and latest-mac.yml, which names both zips. The app is ad-hoc signed
       (electron-builder.yml, mac.identity); no certificate and no secret is involved.
    2. latest-mac.yml is checked against the version and the two zips, and `codesign` has to
       accept both apps: an app without a signature does not start on Apple silicon.
    3. SHA256SUMS.txt is taken from the release (it holds the Windows installer's line), the four
       macOS packages are added to it, and it is checked.
    4. The dmg and zip files, the zip blockmaps, latest-mac.yml and SHA256SUMS.txt are uploaded to
       the release, and only then the release is published and marked as the repository's
       latest. electron-updater reads the latest release: latest.yml on Windows, latest-mac.yml
       on a Mac. Publishing last means no version is offered before both are there.

    Running it again is safe: uploads replace what is there, a release that is published and has
    its macOS files is left alone. If this script fails, the release stays a draft and nobody is
    offered the version; re-run the job.
.PARAMETER Tag
    The release to complete, scrum-control-v<version>. The checkout must be at that tag:
    package.json has to carry the same version.
.PARAMETER DryRun
    Build and check, print what would be uploaded and published, and touch nothing on GitHub (gh
    is not called at all, so SHA256SUMS.txt holds only the macOS lines).
.EXAMPLE
    pwsh -File apps/scrum-control/scripts/ci-release-mac.ps1 -Tag scrum-control-v0.4.0 -DryRun
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Tag,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$appRoot = Split-Path -Parent $PSScriptRoot
$releaseDir = Join-Path $appRoot 'release'
$productName = 'Scrum Control'
# One dmg and one zip each; the names are electron-builder.yml's mac.artifactName.
$archs = @('arm64', 'x64')

if ($Tag -notmatch '^scrum-control-v(\d+\.\d+\.\d+)$') { throw "-Tag '$Tag' is not a scrum-control-v<semver> tag" }
$version = $Matches[1]
$packageVersion = (Get-Content -Path (Join-Path $appRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if ($packageVersion -ne $version) {
    throw "package.json carries version '$packageVersion' but the tag says '$version' - check out $Tag before building its macOS files"
}

function Invoke-Gh {
    # Every gh call that changes the release. Takes an explicit array, like Invoke-Git in
    # ci-release.ps1: a flag must not bind as a prefix of the parameter name.
    param([Parameter(Mandatory = $true)][string[]]$GhArgs)
    if ($DryRun) {
        Write-Host "    [dry-run] gh $($GhArgs -join ' ')" -ForegroundColor DarkGray
        return
    }
    & gh @GhArgs
    if ($LASTEXITCODE -ne 0) { throw "gh $($GhArgs[0..1] -join ' ') failed for $Tag with exit code $LASTEXITCODE" }
}

function Get-ReleaseState {
    # 'none', 'draft' or 'published'. gh finds a draft by its tag like a published release.
    # A missing gh must fail the run instead of reading as "no release".
    $null = Get-Command gh -CommandType Application -ErrorAction Stop
    # gh reports "release not found" on stderr; under 'Stop', Windows PowerShell turns redirected
    # native stderr into a terminating error, so only the exit code may decide here.
    $ErrorActionPreference = 'Continue'
    $answer = & gh release view $Tag --json isDraft --jq '.isDraft' 2>$null
    if ($LASTEXITCODE -ne 0) { return 'none' }
    if ("$answer".Trim() -eq 'true') { return 'draft' }
    return 'published'
}

function Get-ReleaseAssetNames {
    $ErrorActionPreference = 'Continue'
    $names = & gh release view $Tag --json assets --jq '.assets[].name' 2>$null
    if ($LASTEXITCODE -ne 0) { return @() }
    return @($names | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
}

function Get-LatestReleaseTag {
    # Without a tag, gh shows the repository's latest release - the one electron-updater reads.
    $ErrorActionPreference = 'Continue'
    $answer = & gh release view --json tagName --jq '.tagName' 2>$null
    if ($LASTEXITCODE -ne 0) { return '' }
    return "$answer".Trim()
}

# --- the release this run completes -----------------------------------------------------
Write-Host '=== release ===' -ForegroundColor Cyan
if ($DryRun) {
    Write-Host "  [dry-run] $Tag is not looked up on GitHub" -ForegroundColor DarkGray
} else {
    $state = Get-ReleaseState
    Write-Host "  $Tag on GitHub: $state"
    if ($state -eq 'none') {
        throw "GitHub has no release for $Tag - ci-release.ps1 (the Windows job) creates the draft first"
    }
    $assetNames = @(Get-ReleaseAssetNames)
    if ($state -eq 'published') {
        if ($assetNames -contains 'latest-mac.yml') {
            Write-Host "-> nothing to do: $Tag is published and has its macOS files" -ForegroundColor DarkGray
            if ($env:GITHUB_STEP_SUMMARY) {
                Add-Content -Path $env:GITHUB_STEP_SUMMARY -Value "$Tag is already published with its macOS files - nothing done." -Encoding UTF8
            }
            exit 0
        }
        Write-Host "-> $Tag is published without macOS files - adding them" -ForegroundColor Yellow
    }
    # This run makes the release public, so the Windows half has to be whole first: a release
    # without latest.yml would fail the update check of every installed app on Windows.
    $windowsFiles = @("ScrumControl-Setup-$version.exe", "ScrumControl-Setup-$version.exe.blockmap", 'latest.yml', 'SHA256SUMS.txt')
    $missing = @($windowsFiles | Where-Object { $assetNames -notcontains $_ })
    if ($missing.Count -gt 0) {
        throw "the release $Tag lacks $($missing -join ', ') - the Windows job did not finish it. Start the workflow again (Run workflow): it makes the draft again"
    }
}

# --- build ------------------------------------------------------------------------------
Write-Host ''
Write-Host '=== build ===' -ForegroundColor Cyan
Push-Location $appRoot
try {
    # `npm run package:mac` runs typecheck first. The test suite ran in the Windows job, before
    # the tag existed; it is written against Windows paths and does not run here.
    & npm run package:mac
    if ($LASTEXITCODE -ne 0) { throw "npm run package:mac failed with exit code $LASTEXITCODE" }
} finally {
    Pop-Location
}

# What a person downloads (dmg) and what the self-update downloads (zip).
$packages = @()
foreach ($arch in $archs) {
    foreach ($ext in @('dmg', 'zip')) { $packages += "ScrumControl-$version-$arch-mac.$ext" }
}
$latestName = 'latest-mac.yml'
foreach ($name in ($packages + $latestName)) {
    if (-not (Test-Path (Join-Path $releaseDir $name))) { throw "expected artifact not found: release/$name" }
}
# electron-builder writes one next to each zip; the dmg has none (dmg.writeUpdateInfo: false).
$blockmaps = @(Get-ChildItem -Path $releaseDir -Filter "ScrumControl-$version-*-mac.*.blockmap" | ForEach-Object { $_.Name })

# electron-updater trusts latest-mac.yml to name this version and a zip for the Mac it runs on:
# it takes the file with `arm64` in its name on Apple silicon and the other one on Intel. A file
# from another build, or from a run that built one architecture only, would break every Mac's
# update after publishing, so it is checked here instead.
$latest = Get-Content -Path (Join-Path $releaseDir $latestName) -Raw -Encoding UTF8
$versionPattern = '(?m)^version:\s*' + [regex]::Escape($version) + '[ \t\r]*$'
if ($latest -notmatch $versionPattern) { throw "latest-mac.yml does not name version $version" }
foreach ($arch in $archs) {
    $zipName = "ScrumControl-$version-$arch-mac.zip"
    $urlPattern = '(?m)^\s*-\s*url:\s*' + [regex]::Escape($zipName) + '[ \t\r]*$'
    if ($latest -notmatch $urlPattern) { throw "latest-mac.yml does not list $zipName - both architectures have to come from one electron-builder run" }
}
Write-Host "  latest-mac.yml names $version and both zips" -ForegroundColor Green

# --- signature --------------------------------------------------------------------------
# electron-builder leaves the two apps it packed in release/mac (x64) and release/mac-arm64.
Write-Host ''
Write-Host '=== signature ===' -ForegroundColor Cyan
$codesign = Get-Command codesign -CommandType Application -ErrorAction SilentlyContinue
if ($codesign) {
    $apps = @(Get-ChildItem -Path $releaseDir -Directory -Filter 'mac*' |
        ForEach-Object { Join-Path $_.FullName "$productName.app" } |
        Where-Object { Test-Path $_ })
    if ($apps.Count -lt $archs.Count) {
        throw "expected $($archs.Count) apps under release/mac*, found $($apps.Count) - cannot check their signatures"
    }
    foreach ($app in $apps) {
        & codesign --verify --deep --strict $app
        if ($LASTEXITCODE -ne 0) {
            throw "codesign does not accept $app - without a valid (ad-hoc) signature the app does not start on Apple silicon"
        }
        Write-Host "  signature ok: $app" -ForegroundColor Green
    }
} else {
    # Only where there is no codesign at all, which is not a Mac - and there the build above fails.
    Write-Host '  codesign not found - signatures not checked' -ForegroundColor Yellow
}

# --- checksums --------------------------------------------------------------------------
Write-Host ''
Write-Host '=== checksums ===' -ForegroundColor Cyan
$sumsPath = Join-Path $releaseDir 'SHA256SUMS.txt'
$sumsLines = @()
if (-not $DryRun) {
    # The Windows installer's line comes from the release itself, never from this checkout.
    $sumsDir = Join-Path ([IO.Path]::GetTempPath()) "release-sums-$PID"
    New-Item -ItemType Directory -Path $sumsDir -Force | Out-Null
    & gh release download $Tag --pattern 'SHA256SUMS.txt' --dir $sumsDir --clobber
    if ($LASTEXITCODE -ne 0) { throw "could not download SHA256SUMS.txt from $Tag - the Windows job attaches it to the draft" }
    # A line of a macOS file is from an earlier attempt of this script and is written again below.
    foreach ($line in @(Get-Content -Path (Join-Path $sumsDir 'SHA256SUMS.txt') -Encoding UTF8)) {
        if ($line -match '^[0-9a-f]{64} \*(.+)$') {
            if ($packages -notcontains $Matches[1]) { $sumsLines += $line }
        }
    }
    if ($sumsLines.Count -eq 0) { throw "SHA256SUMS.txt of $Tag does not name the Windows installer - the draft is incomplete" }
}
foreach ($name in $packages) {
    $hash = (Get-FileHash -Path (Join-Path $releaseDir $name) -Algorithm SHA256).Hash.ToLower()
    $sizeMb = [math]::Round((Get-Item (Join-Path $releaseDir $name)).Length / 1MB, 1)
    $sumsLines += "$hash *$name"
    Write-Host "  $name ($sizeMb MB)" -ForegroundColor Green
    Write-Host "  sha256 $hash" -ForegroundColor Green
}
[IO.File]::WriteAllText($sumsPath, (($sumsLines -join "`n") + "`n"), (New-Object System.Text.UTF8Encoding($false)))

# Self-check: the documented format is "<sha256> *<filename>" per line, and every package of
# this run has to be in the file that is uploaded.
$written = @(Get-Content -Path $sumsPath -Encoding UTF8)
foreach ($line in $written) {
    if ($line -notmatch '^[0-9a-f]{64} \*.+$') {
        throw "SHA256SUMS.txt self-check failed: line '$line' does not match '<sha256> *<filename>'"
    }
}
foreach ($name in $packages) {
    if (@($written | Where-Object { $_.EndsWith(" *$name") }).Count -ne 1) {
        throw "SHA256SUMS.txt self-check failed: expected exactly one line for $name"
    }
}

# --- upload, then publish ---------------------------------------------------------------
Write-Host ''
Write-Host '=== publish ===' -ForegroundColor Cyan
$files = @()
foreach ($name in ($packages + $blockmaps + $latestName)) { $files += (Join-Path $releaseDir $name) }
$files += $sumsPath
# --clobber: a second attempt replaces the files of the first one.
Invoke-Gh (@('release', 'upload', $Tag) + $files + @('--clobber'))

# Published and latest in one step, and last: from here on the app's self-update on Windows and
# on a Mac sees this version, and both latest.yml and latest-mac.yml are there.
Invoke-Gh @('release', 'edit', $Tag, '--draft=false', '--latest')

if ($DryRun) { exit 0 }
Write-Host "published GitHub release $Tag" -ForegroundColor Green

$latestTag = Get-LatestReleaseTag
$latestNote = ''
if ($latestTag -ne $Tag) {
    # Not an error that a re-run could repair: the release is out. But until it is the latest
    # one, no installed app is offered it.
    $latestNote = "GitHub names '$latestTag' as the latest release, not $Tag - no app updates to it until that is fixed: gh release edit $Tag --latest"
    Write-Host "WARNING: $latestNote" -ForegroundColor Red
}

if ($env:GITHUB_STEP_SUMMARY) {
    $lines = @(
        '## Released',
        '',
        "- **$productName $version** - tag ``$Tag``, published and marked latest"
    )
    foreach ($name in $packages) { $lines += "- ``$name``" }
    if ($latestNote) { $lines += @('', "**Warning:** $latestNote") }
    Add-Content -Path $env:GITHUB_STEP_SUMMARY -Value ($lines -join "`n") -Encoding UTF8
}
exit 0
