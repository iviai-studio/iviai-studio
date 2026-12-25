[CmdletBinding()]
param(
    [ValidateSet("portable", "dir")]
    [string]$Target = "portable",
    [switch]$SkipFrontend,
    [switch]$Clean,
    [switch]$Package,
    [string]$Version = ""
)

$ErrorActionPreference = "Stop"

function Stop-RunningIviai {
    param([string]$ReleaseDir)
    if ($PSVersionTable.PSEdition -eq "Desktop" -or $IsWindows) {
        $procs = Get-Process -ErrorAction SilentlyContinue | Where-Object {
            $_.ProcessName -like "IVIai-Studio*" -or
            $_.ProcessName -like "forgehub-backend*" -or
            ($_.Path -and $ReleaseDir -and $_.Path.StartsWith($ReleaseDir, [System.StringComparison]::OrdinalIgnoreCase))
        }
        if ($procs) {
            Write-Host "`nEncerrando instancias em execucao do IVIai Studio..." -ForegroundColor Yellow
            foreach ($p in $procs) {
                Write-Host ("  - Parando {0} (PID {1})" -f $p.ProcessName, $p.Id) -ForegroundColor DarkYellow
                Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
            }
            Start-Sleep -Milliseconds 600
        }
    } else {
        & pkill -if "IVIai-Studio" 2>$null
        & pkill -f "forgehub-backend" 2>$null
        Start-Sleep -Milliseconds 400
    }
}

$RepoRoot   = $PSScriptRoot
$ReleaseDir = Join-Path $RepoRoot "forgehub-app\release"
$IsWin      = ($PSVersionTable.PSEdition -eq "Desktop" -or $IsWindows)

$VenvPython = if ($IsWin) {
    Join-Path $RepoRoot ".venv\Scripts\python.exe"
} else {
    Join-Path $RepoRoot ".venv/bin/python"
}

if (-not (Test-Path $VenvPython)) {
    throw "Python da virtualenv nao encontrado em: $VenvPython"
}

Stop-RunningIviai -ReleaseDir $ReleaseDir

$BuildScript = Join-Path $RepoRoot "packaging\build_standalone.py"
$pyArgs = @($BuildScript, "--target", $Target)
if ($SkipFrontend) { $pyArgs += "--skip-frontend" }
if ($Clean)        { $pyArgs += "--clean" }
if ($Package)      { $pyArgs += "--package" }
if ($Version)      { $pyArgs += @("--version-override", $Version) }

& $VenvPython @pyArgs
exit $LASTEXITCODE
