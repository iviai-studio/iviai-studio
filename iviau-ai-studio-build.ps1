[CmdletBinding()]
param(
    [ValidateSet("portable", "dir")]
    [string]$Target = "portable",
    [switch]$SkipFrontend,
    [switch]$Clean
)

$ErrorActionPreference = "Stop"

function Invoke-Checked {
    param(
        [Parameter(Mandatory)][string]$FilePath,
        [string[]]$Arguments = @(),
        [string]$WorkingDirectory = (Get-Location).Path
    )
    Push-Location $WorkingDirectory
    try {
        & $FilePath @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "Comando falhou (exit code $LASTEXITCODE): $FilePath $($Arguments -join ' ')"
        }
    } finally {
        Pop-Location
    }
}

function Get-StationPlatform {
    if ($PSVersionTable.PSEdition -eq "Desktop" -or $IsWindows) { return "win" }
    if ($IsMacOS) { return "mac" }
    if ($IsLinux) { return "linux" }
    throw "Sistema operacional nao suportado."
}

function Normalize-Arch {
    param([string]$Raw)
    switch ($Raw.ToUpperInvariant()) {
        { $_ -in @("X64", "AMD64", "X86_64") } { return "x64" }
        { $_ -in @("ARM64", "AARCH64") }       { return "arm64" }
        { $_ -in @("X86", "IA32", "I386", "I686") } { return "ia32" }
        default { throw "Arquitetura nao suportada: '$Raw'" }
    }
}

function Get-StationArch {
    try {
        $osArch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
        if ($osArch) { return Normalize-Arch $osArch }
    } catch {}
    if ($env:PROCESSOR_ARCHITEW6432) { return Normalize-Arch $env:PROCESSOR_ARCHITEW6432 }
    if ($env:PROCESSOR_ARCHITECTURE) { return Normalize-Arch $env:PROCESSOR_ARCHITECTURE }
    $uname = (& uname -m 2>$null)
    if ($uname) { return Normalize-Arch $uname.Trim() }
    throw "Nao foi possivel detectar a arquitetura da estacao."
}

function Stop-RunningIviau {
    param([string]$Platform, [string]$ReleaseDir)
    if ($Platform -eq "win") {
        $procs = Get-Process -ErrorAction SilentlyContinue | Where-Object {
            $_.ProcessName -like "IVIAU-AI-Studio*" -or
            $_.ProcessName -like "forgehub-backend*" -or
            ($_.Path -and $ReleaseDir -and $_.Path.StartsWith($ReleaseDir, [System.StringComparison]::OrdinalIgnoreCase))
        }
        if ($procs) {
            Write-Host "`nEncerrando instancias em execucao do IVIAU AI Studio..." -ForegroundColor Yellow
            foreach ($p in $procs) {
                Write-Host ("  - Parando {0} (PID {1})" -f $p.ProcessName, $p.Id) -ForegroundColor DarkYellow
                Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
            }
            Start-Sleep -Milliseconds 600
        }
    } else {
        & pkill -f "IVIAU-AI-Studio" 2>$null
        & pkill -f "forgehub-backend" 2>$null
        Start-Sleep -Milliseconds 400
    }
}

$RepoRoot   = $PSScriptRoot
$AppDir     = Join-Path $RepoRoot "forgehub-app"
$ReleaseDir = Join-Path $AppDir "release"
$Platform   = Get-StationPlatform
$Arch       = Get-StationArch
$DataSep    = if ($Platform -eq "win") { ";" } else { ":" }

$PkgJson = Get-Content (Join-Path $AppDir "package.json") -Raw | ConvertFrom-Json
$Version = if ($PkgJson.version) { $PkgJson.version } else { "0.2.11" }

$NpmCmd = if ($Platform -eq "win") { "npm.cmd" } else { "npm" }
$VenvPython = if ($Platform -eq "win") {
    Join-Path $RepoRoot ".venv\Scripts\python.exe"
} else {
    Join-Path $RepoRoot ".venv/bin/python"
}

if (-not (Test-Path $VenvPython)) {
    throw "Python da virtualenv nao encontrado em: $VenvPython"
}

$pyMachineRaw = (& $VenvPython -c "import platform; print(platform.machine())").Trim()
$pyArch = Normalize-Arch $pyMachineRaw
if ($pyArch -ne $Arch) {
    Write-Warning "Arquitetura do Python ($pyArch) difere da estacao ($Arch). Usando '$pyArch'."
    $Arch = $pyArch
}

$ArtifactBaseName = if ($Target -eq "portable") {
    "IVIAU-AI-Studio-$Version-$Arch-portable"
} else {
    "IVIAU-AI-Studio-$Version-$Arch"
}

Write-Host "=== IVIAU AI Studio Standalone Build (Browser + System Tray) ===" -ForegroundColor Cyan
Write-Host "Versao     : $Version"
Write-Host "Plataforma : $Platform"
Write-Host "Arquitetura: $Arch"
Write-Host "Alvo       : $Target"
Write-Host "Saida      : $ReleaseDir"

# 1. Build do frontend (Vite + TypeScript)
if (-not $SkipFrontend) {
    Write-Host "`n[1/2] Compilando frontend (Vite + TypeScript)..." -ForegroundColor Yellow
    Invoke-Checked -FilePath $NpmCmd -Arguments @("run", "build") -WorkingDirectory $AppDir
} else {
    Write-Host "`n[1/2] Build do frontend ignorado (-SkipFrontend)." -ForegroundColor DarkGray
}

# Garantir PyInstaller instalado na .venv
& $VenvPython -m PyInstaller --version *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host "`nInstalando PyInstaller na .venv..." -ForegroundColor Yellow
    Invoke-Checked -FilePath $VenvPython -Arguments @("-m", "pip", "install", "pyinstaller") -WorkingDirectory $RepoRoot
}

# 2. Empacotamento standalone (Python backend + frontend dist + assets)
Stop-RunningIviau -Platform $Platform -ReleaseDir $ReleaseDir

Write-Host "`n[2/2] Gerando executavel standalone ($Target / $Arch) com PyInstaller..." -ForegroundColor Yellow

$EntryScript = Join-Path $RepoRoot "packaging\backend_entry.py"
$WorkDir     = Join-Path $RepoRoot "backend-build"
$DistAssets  = Join-Path $AppDir "dist"
$WorkflowsDir = Join-Path $RepoRoot "workflows"
$WildcardsDir = Join-Path $RepoRoot "wildcards"
$DocsDir     = Join-Path $RepoRoot "docs"
$IconPng     = Join-Path $AppDir "icons\icon.png"
$IconIco     = Join-Path $AppDir "icons\icon.ico"

$pyArgs = @(
    "-m", "PyInstaller",
    $EntryScript,
    "--name", $ArtifactBaseName,
    "--noconfirm",
    "--distpath", $ReleaseDir,
    "--workpath", $WorkDir,
    "--specpath", $WorkDir,
    "--paths", $RepoRoot,
    "--collect-submodules", "uvicorn",
    "--collect-submodules", "pystray",
    "--collect-data", "certifi",
    "--add-data", "${DistAssets}${DataSep}frontend",
    "--add-data", "${WorkflowsDir}${DataSep}workflows",
    "--add-data", "${WildcardsDir}${DataSep}wildcards",
    "--add-data", "${DocsDir}${DataSep}docs",
    "--add-data", "${IconPng}${DataSep}icons",
    "--add-data", "${IconIco}${DataSep}icons",
    "--exclude-module", "numpy",
    "--exclude-module", "imageio_ffmpeg",
    "--exclude-module", "tkinter",
    "--exclude-module", "pytest"
)

if ($Target -eq "portable") {
    $pyArgs += "--onefile"
} else {
    $pyArgs += "--onedir"
}

if ($Platform -eq "win") {
    $pyArgs += "--noconsole"
    $IconPath = Join-Path $AppDir "icons\icon.ico"
    if (Test-Path $IconPath) {
        $pyArgs += @("--icon", $IconPath)
    }
} elseif ($Platform -eq "mac") {
    $pyArgs += "--windowed"
}

if ($Clean) {
    $pyArgs += "--clean"
}

$sw = [System.Diagnostics.Stopwatch]::StartNew()
Invoke-Checked -FilePath $VenvPython -Arguments $pyArgs -WorkingDirectory $RepoRoot
$sw.Stop()

Write-Host ("`nBuild concluido com sucesso em {0:N1}s!" -f $sw.Elapsed.TotalSeconds) -ForegroundColor Green
if ($Target -eq "portable") {
    $ext = if ($Platform -eq "win") { ".exe" } else { "" }
    $outFile = Join-Path $ReleaseDir ($ArtifactBaseName + $ext)
    if (Test-Path $outFile) {
        $item = Get-Item $outFile
        Write-Host ("  - {0} ({1:N1} MB)" -f $item.FullName, ($item.Length / 1MB))
    }
} else {
    $outDir = Join-Path $ReleaseDir $ArtifactBaseName
    if (Test-Path $outDir) {
        $sum = (Get-ChildItem $outDir -Recurse -File | Measure-Object Length -Sum).Sum
        Write-Host ("  - {0} ({1:N1} MB descompactado)" -f $outDir, ($sum / 1MB))
    }
}
