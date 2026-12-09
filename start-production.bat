@echo off
setlocal
chcp 65001 > nul
cd /d "%~dp0"
if not defined COZY_DEPLOY_DIR set "COZY_DEPLOY_DIR=D:/CozyGameProduction"
echo ========================================================
echo   [COZY PRODUCTION] Dang khoi dong may chu chinh thuc...
echo   Thu muc deploy: %COZY_DEPLOY_DIR%
echo ========================================================
echo.
node infra/deploy/windows-control.mjs start
if errorlevel 1 (
    echo.
    echo [LOI] Khong the khoi dong Production! Kiem tra log tai %COZY_DEPLOY_DIR%\logs\supervisor.log
) else (
    echo.
    echo [OK] Production da bat thanh cong va san sang!
    echo      Truy cap: https://play.devtizo.vip
)
echo.
pause
