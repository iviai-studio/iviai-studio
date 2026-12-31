@echo off
setlocal enabledelayedexpansion

REM ============================================================================
REM ForgeHub (huchukato) parallel launcher / restarter (Windows)
REM Executa o ForgeHub em paralelo ao IVIai Studio sem alterar o codigo do repo.
REM
REM Uso:
REM   ForgeHub.bat                 -> inicia ou reinicia (padrao: restart)
REM   ForgeHub.bat start           -> inicia (nao reinicia se ja estiver rodando)
REM   ForgeHub.bat restart         -> para (se ativo) e inicia novamente
REM   ForgeHub.bat stop            -> para o servidor
REM   ForgeHub.bat status          -> verifica se o servidor esta rodando
REM   ForgeHub.bat logs            -> exibe as ultimas linhas do log
REM
REM Opcoes adicionais (combinaveis com start / restart / stop / status):
REM   --port <porta>               -> porta HTTP do ForgeHub (padrao: 8485)
REM   --pull / --no-pull           -> faz git pull antes de iniciar (padrao: --pull)
REM   --build                      -> forca recompilacao do frontend antes de iniciar
REM   --fg                         -> executa em primeiro plano (logs no terminal)
REM   --open                       -> abre o navegador ao concluir o inicio (padrao)
REM   --no-open                    -> nao abre o navegador ao concluir o inicio
REM ============================================================================

cd /d "%~dp0"

set "SCRIPT_NAME=%~nx0"
set "STUDIO_DIR=%CD%"

REM Resolve o diretorio do ForgeHub (..\huchukato\ForgeHub ou ..\..\huchukato\ForgeHub)
set "FORGEHUB_DIR="
if exist "%STUDIO_DIR%\..\huchukato\ForgeHub\forgehub_backend\main.py" (
    for %%I in ("%STUDIO_DIR%\..\huchukato\ForgeHub") do set "FORGEHUB_DIR=%%~fI"
) else if exist "%STUDIO_DIR%\..\..\huchukato\ForgeHub\forgehub_backend\main.py" (
    for %%I in ("%STUDIO_DIR%\..\..\huchukato\ForgeHub") do set "FORGEHUB_DIR=%%~fI"
)

if not defined FORGEHUB_DIR (
    echo [x] Diretorio do ForgeHub nao encontrado em:
    echo     - %STUDIO_DIR%\..\huchukato\ForgeHub
    echo     - %STUDIO_DIR%\..\..\huchukato\ForgeHub
    exit /b 1
)

set "DATA_DIR=%FORGEHUB_DIR%\data"
set "PID_FILE=%DATA_DIR%\forgehub-parallel.pid"
set "LOG_FILE=%DATA_DIR%\forgehub-parallel.log"
set "OUT_LOG=%DATA_DIR%\forgehub-parallel.out.log"
set "VENV_PY=%FORGEHUB_DIR%\.venv\Scripts\python.exe"
set "APP_DIR=%FORGEHUB_DIR%\forgehub-app"

set "ACTION=restart"
set "DO_PULL=1"
set "DO_BUILD=0"
set "FOREGROUND=0"
set "OPEN_BROWSER=1"
set "CLI_PORT="

:parse_args
if "%~1"=="" goto :args_done
if /i "%~1"=="start"   (set "ACTION=start"   & shift & goto :parse_args)
if /i "%~1"=="restart" (set "ACTION=restart" & shift & goto :parse_args)
if /i "%~1"=="stop"    (set "ACTION=stop"    & shift & goto :parse_args)
if /i "%~1"=="status"  (set "ACTION=status"  & shift & goto :parse_args)
if /i "%~1"=="logs"    (set "ACTION=logs"    & shift & goto :parse_args)
if /i "%~1"=="--pull"    (set "DO_PULL=1"    & shift & goto :parse_args)
if /i "%~1"=="--no-pull" (set "DO_PULL=0"    & shift & goto :parse_args)
if /i "%~1"=="--build"   (set "DO_BUILD=1"   & shift & goto :parse_args)
if /i "%~1"=="--fg"    (set "FOREGROUND=1"   & shift & goto :parse_args)
if /i "%~1"=="--open"    (set "OPEN_BROWSER=1" & shift & goto :parse_args)
if /i "%~1"=="--no-open" (set "OPEN_BROWSER=0" & shift & goto :parse_args)
if /i "%~1"=="--port" (
    if "%~2"=="" (
        echo [!] --port requer um numero de porta.
        goto :usage
    )
    set "CLI_PORT=%~2"
    shift & shift & goto :parse_args
)
set "_ARG=%~1"
if /i "!_ARG:~0,7!"=="--port=" (
    set "CLI_PORT=!_ARG:~7!"
    shift & goto :parse_args
)
if /i "%~1"=="-h"      goto :usage
if /i "%~1"=="--help"  goto :usage
echo [!] Argumento desconhecido: %~1
goto :usage

:args_done

REM -- Carrega FORGEHUB_HOST do .env do ForgeHub, mas fixa a porta paralela (padrao 8485) --
set "FH_HOST=127.0.0.1"
set "FH_PORT=8485"
if exist "%FORGEHUB_DIR%\.env" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%FORGEHUB_DIR%\.env") do (
        set "K=%%A"
        set "V=%%B"
        if /i "!K!"=="FORGEHUB_HOST" if not "!V!"=="" set "FH_HOST=!V!"
    )
)
if defined CLI_PORT set "FH_PORT=%CLI_PORT%"

set "CHECK_HOST=%FH_HOST%"
if "%CHECK_HOST%"=="0.0.0.0" set "CHECK_HOST=127.0.0.1"
set "BASE_URL=http://%CHECK_HOST%:%FH_PORT%"

if /i "%ACTION%"=="status"  goto :cmd_status
if /i "%ACTION%"=="logs"    goto :cmd_logs
if /i "%ACTION%"=="stop"    goto :cmd_stop
if /i "%ACTION%"=="start"   goto :cmd_start
if /i "%ACTION%"=="restart" goto :cmd_restart

:usage
echo Uso: %SCRIPT_NAME% [start^|restart^|stop^|status^|logs] [--port ^<porta^>] [--pull^|--no-pull] [--build] [--fg] [--open^|--no-open]
exit /b 1

:cmd_logs
if not exist "%LOG_FILE%" (
    echo [i] Arquivo de log ainda nao existe: %LOG_FILE%
    exit /b 0
)
powershell -NoProfile -Command "Get-Content -Path '%LOG_FILE%' -Tail 40"
exit /b 0

:cmd_status
call :find_running_pid RUNNING_PID
if defined RUNNING_PID (
    echo [OK] ForgeHub em execucao ^(PID !RUNNING_PID!^) -^> %BASE_URL%
    exit /b 0
) else (
    echo [--] ForgeHub parado ^(porta %FH_PORT% livre^).
    exit /b 1
)

:cmd_stop
call :stop_server
exit /b %ERRORLEVEL%

:cmd_start
call :find_running_pid RUNNING_PID
if defined RUNNING_PID (
    echo [i] ForgeHub ja esta em execucao ^(PID !RUNNING_PID!^) -^> %BASE_URL%
    echo     Use "%SCRIPT_NAME% restart" para reiniciar.
    if "%OPEN_BROWSER%"=="1" call :open_browser
    exit /b 0
)
call :ensure_setup || exit /b 1
call :start_server
exit /b %ERRORLEVEL%

:cmd_restart
call :stop_server
call :ensure_setup || exit /b 1
call :start_server
exit /b %ERRORLEVEL%

REM ============================================================================
REM Subrotinas
REM ============================================================================

:find_running_pid
set "%~1="
for /f "tokens=5" %%P in ('netstat -ano -p TCP 2^>nul ^| findstr /R /C:":%FH_PORT% .*LISTENING"') do (
    if not "%%P"=="0" (
        set "%~1=%%P"
        goto :eof
    )
)
if exist "%PID_FILE%" (
    set /p FILE_PID=<"%PID_FILE%"
    if defined FILE_PID (
        tasklist /FI "PID eq !FILE_PID!" 2>nul | findstr /C:"!FILE_PID!" >nul
        if not errorlevel 1 (
            set "%~1=!FILE_PID!"
            goto :eof
        )
    )
)
goto :eof

:stop_server
set "STOPPED=0"

if exist "%PID_FILE%" (
    set /p OLD_PID=<"%PID_FILE%"
    if defined OLD_PID (
        tasklist /FI "PID eq !OLD_PID!" 2>nul | findstr /C:"!OLD_PID!" >nul
        if not errorlevel 1 (
            echo [*] Encerrando ForgeHub ^(PID !OLD_PID!^)...
            powershell -NoProfile -ExecutionPolicy Bypass -Command "$id = [int]'!OLD_PID!'; Get-CimInstance Win32_Process -Filter ('ParentProcessId=' + $id) -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Stop-Process -Id $id -Force -ErrorAction SilentlyContinue" >nul 2>&1
            set "STOPPED=1"
        )
    )
    del /q "%PID_FILE%" >nul 2>&1
)

for /f "tokens=5" %%P in ('netstat -ano -p TCP 2^>nul ^| findstr /R /C:":%FH_PORT% .*LISTENING"') do (
    if not "%%P"=="0" (
        echo [*] Encerrando processo na porta %FH_PORT% ^(PID %%P^)...
        powershell -NoProfile -ExecutionPolicy Bypass -Command "Stop-Process -Id %%P -Force -ErrorAction SilentlyContinue" >nul 2>&1
        set "STOPPED=1"
    )
)

if "%STOPPED%"=="0" (
    echo [i] Nenhum processo do ForgeHub estava em execucao na porta %FH_PORT%.
    exit /b 0
)

REM Aguarda a porta liberar (ate 5 segundos)
powershell -NoProfile -ExecutionPolicy Bypass -Command "$port = [int]'%FH_PORT%'; for ($i = 0; $i -lt 10; $i++) { $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue; if (-not $c) { exit 0 }; Start-Sleep -Milliseconds 500 }; exit 0" >nul 2>&1
echo [OK] ForgeHub encerrado.
exit /b 0

:ensure_setup
if "%DO_PULL%"=="1" (
    if exist "%FORGEHUB_DIR%\.git" (
        echo [*] Atualizando ForgeHub ^(git pull --ff-only^)...
        git -C "%FORGEHUB_DIR%" pull --ff-only
        if errorlevel 1 (
            echo [!] Aviso: falha ao executar git pull --ff-only; seguindo com a versao local.
        )
    )
)

if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"

if not exist "%FORGEHUB_DIR%\.env" (
    if exist "%FORGEHUB_DIR%\.env.example" (
        echo [*] .env nao encontrado - criando copia de .env.example...
        copy "%FORGEHUB_DIR%\.env.example" "%FORGEHUB_DIR%\.env" >nul
    )
)

if not exist "%VENV_PY%" (
    echo [*] Criando .venv e instalando dependencias do backend...
    python -m venv "%FORGEHUB_DIR%\.venv" || exit /b 1
    "%VENV_PY%" -m pip install -e "%FORGEHUB_DIR%" || exit /b 1
)

if not exist "%APP_DIR%\node_modules" (
    echo [*] Instalando dependencias do frontend...
    pushd "%APP_DIR%"
    call npm.cmd install
    set "NPM_ERR=!ERRORLEVEL!"
    popd
    if not "!NPM_ERR!"=="0" exit /b !NPM_ERR!
    set "DO_BUILD=1"
)

if not exist "%APP_DIR%\dist\index.html" set "DO_BUILD=1"

if "%DO_BUILD%"=="0" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$dist = Get-Item -LiteralPath '%APP_DIR%\dist\index.html' -ErrorAction SilentlyContinue; if (-not $dist) { exit 1 }; $dt = $dist.LastWriteTimeUtc; $files = @(); if (Test-Path '%APP_DIR%\src') { $files += Get-ChildItem -LiteralPath '%APP_DIR%\src' -Recurse -File }; foreach ($f in @('index.html','package.json','vite.config.mts','tsconfig.json')) { $p = Join-Path '%APP_DIR%' $f; if (Test-Path $p) { $files += Get-Item -LiteralPath $p } }; if ($files | Where-Object { $_.LastWriteTimeUtc -gt $dt } | Select-Object -First 1) { exit 1 } else { exit 0 }"
    if errorlevel 1 (
        echo [*] Alteracoes detectadas no frontend - recompilando...
        set "DO_BUILD=1"
    )
)

if "%DO_BUILD%"=="1" (
    echo [*] Compilando frontend...
    pushd "%APP_DIR%"
    call npm.cmd run build
    set "BUILD_ERR=!ERRORLEVEL!"
    popd
    if not "!BUILD_ERR!"=="0" exit /b !BUILD_ERR!
)

exit /b 0

:start_server
REM Sobrescreve FORGEHUB_HOST/PORT no ambiente para nao alterar o .env nem o codigo do huchukato
set "FORGEHUB_HOST=%FH_HOST%"
set "FORGEHUB_PORT=%FH_PORT%"

if "%FOREGROUND%"=="1" (
    echo [*] Iniciando ForgeHub em primeiro plano -^> %BASE_URL%
    pushd "%FORGEHUB_DIR%"
    "%VENV_PY%" -m forgehub_backend.main
    set "RUN_ERR=!ERRORLEVEL!"
    popd
    exit /b %RUN_ERR%
)

echo [*] Iniciando ForgeHub em segundo plano ^(%BASE_URL%^)...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$p = Start-Process -FilePath '%VENV_PY%' -ArgumentList '-m','forgehub_backend.main' -WorkingDirectory '%FORGEHUB_DIR%' -WindowStyle Hidden -RedirectStandardOutput '%OUT_LOG%' -RedirectStandardError '%LOG_FILE%' -PassThru; Set-Content -Path '%PID_FILE%' -Value $p.Id -NoNewline"

if errorlevel 1 (
    echo [x] Falha ao iniciar o processo do ForgeHub.
    exit /b 1
)

set /p NEW_PID=<"%PID_FILE%"

REM Aguarda o endpoint /health responder (ate 15 segundos)
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ok = $false; for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -Uri '%BASE_URL%/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if (-not $ok) { exit 1 }"

if errorlevel 1 (
    echo [x] Servidor nao respondeu em %BASE_URL%/health dentro do tempo limite.
    echo     Ultimas linhas do log ^(%LOG_FILE%^):
    if exist "%LOG_FILE%" powershell -NoProfile -Command "Get-Content -Path '%LOG_FILE%' -Tail 20"
    exit /b 1
)

echo [OK] ForgeHub iniciado ^(PID %NEW_PID%^) -^> %BASE_URL%
echo      Logs: %LOG_FILE%
if "%OPEN_BROWSER%"=="1" call :open_browser
exit /b 0

:open_browser
set "FF_DEV="
if exist "%ProgramFiles%\Firefox Developer Edition\firefox.exe" set "FF_DEV=%ProgramFiles%\Firefox Developer Edition\firefox.exe"
if not defined FF_DEV if exist "%ProgramFiles(x86)%\Firefox Developer Edition\firefox.exe" set "FF_DEV=%ProgramFiles(x86)%\Firefox Developer Edition\firefox.exe"
if not defined FF_DEV if exist "%LOCALAPPDATA%\Firefox Developer Edition\firefox.exe" set "FF_DEV=%LOCALAPPDATA%\Firefox Developer Edition\firefox.exe"
set "FORGEHUB_OPEN_EXE="
set "OPEN_URL=%BASE_URL%"
if exist "%APP_DIR%\dist\index.html" (
    for /f "usebackq delims=" %%T in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "(Get-Item -LiteralPath '%APP_DIR%\dist\index.html').LastWriteTimeUtc.Ticks"`) do set "OPEN_URL=%BASE_URL%/?v=%%T"
)
set "FORGEHUB_OPEN_URL=%OPEN_URL%"
if defined FF_DEV (
    echo [*] Abrindo Firefox Developer Edition ^(perfil "default"^) -^> %OPEN_URL%
    set "FORGEHUB_OPEN_EXE=!FF_DEV!"
) else (
    echo [i] Firefox Developer Edition nao encontrado; abrindo navegador padrao -^> %OPEN_URL%
)
REM Lanca via shell do Desktop (explorer.exe) com SW_SHOWNORMAL para evitar herdar SW_HIDE/ConPTY do terminal
REM e traz a janela do navegador para o primeiro plano via Win32.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$exe = $env:FORGEHUB_OPEN_EXE; $url = $env:FORGEHUB_OPEN_URL; $target = if ($exe) { $exe } else { $url }; $q = [char]34; $argsStr = if ($exe) { '-P ' + $q + 'default' + $q + ' ' + $q + $url + $q } else { '' }; $launched = $false; try { $shell = New-Object -ComObject Shell.Application; $desktop = $shell.Windows().FindWindowSW(0, $null, 8, [ref]0, 1); if ($desktop) { $desktop.Document.Application.ShellExecute($target, $argsStr, '', 'open', 1); $launched = $true } } catch {}; if (-not $launched) { if ($exe) { Start-Process -FilePath $exe -ArgumentList '-P','default',$url -WindowStyle Normal } else { Start-Process -FilePath $url -WindowStyle Normal } }; Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class FhWin32 { [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr hWnd); [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow); [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr hWnd); [DllImport(\"user32.dll\")] public static extern bool BringWindowToTop(IntPtr hWnd); [DllImport(\"user32.dll\")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab); [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId); [DllImport(\"user32.dll\")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach); [DllImport(\"kernel32.dll\")] public static extern uint GetCurrentThreadId(); }' -ErrorAction SilentlyContinue; $names = if ($exe) { @('firefox') } else { @('firefox','chrome','msedge','brave','opera') }; $hwnd = [IntPtr]::Zero; for ($i = 0; $i -lt 15; $i++) { $procs = Get-Process -Name $names -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }; if ($exe) { $matched = $procs | Where-Object { try { $_.Path -eq $exe } catch { $false } }; if ($matched) { $procs = $matched } }; $p = $procs | Select-Object -First 1; if ($p) { $hwnd = $p.MainWindowHandle; break }; Start-Sleep -Milliseconds 200 }; if ($hwnd -ne [IntPtr]::Zero) { if ([FhWin32]::IsIconic($hwnd)) { [FhWin32]::ShowWindow($hwnd, 9) | Out-Null }; $fg = [FhWin32]::GetForegroundWindow(); $fgPid = 0; $fgTid = [FhWin32]::GetWindowThreadProcessId($fg, [ref]$fgPid); $curTid = [FhWin32]::GetCurrentThreadId(); if ($fgTid -ne 0 -and $fgTid -ne $curTid) { [FhWin32]::AttachThreadInput($curTid, $fgTid, $true) | Out-Null }; [FhWin32]::BringWindowToTop($hwnd) | Out-Null; [FhWin32]::SetForegroundWindow($hwnd) | Out-Null; [FhWin32]::SwitchToThisWindow($hwnd, $true); if ($fgTid -ne 0 -and $fgTid -ne $curTid) { [FhWin32]::AttachThreadInput($curTid, $fgTid, $false) | Out-Null } }"
goto :eof
