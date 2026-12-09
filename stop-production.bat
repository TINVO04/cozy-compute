@echo off
setlocal
chcp 65001 > nul
cd /d "%~dp0"
if not defined COZY_DEPLOY_DIR set "COZY_DEPLOY_DIR=D:/CozyGameProduction"
echo ========================================================
echo   [COZY PRODUCTION] Dang dung may chu chinh thuc...
echo   Thu muc deploy: %COZY_DEPLOY_DIR%
echo ========================================================
echo.
node infra/deploy/windows-control.mjs stop
if errorlevel 1 (
    echo.
    echo [THONG BAO] Khong ket noi duoc Supervisor — co the Production da tat san!
) else (
    echo.
    echo [OK] Da dung toan bo dich vu Production (Redis, API, Realtime, Caddy)!
)
echo.
pause
