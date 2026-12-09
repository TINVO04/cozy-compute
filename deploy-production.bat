@echo off
setlocal
chcp 65001 > nul
cd /d "%~dp0"
if not defined COZY_DEPLOY_DIR set "COZY_DEPLOY_DIR=D:/CozyGameProduction"
echo ========================================================
echo   [COZY PRODUCTION] Dang dong goi & cap nhat Production...
echo   Thu muc deploy: %COZY_DEPLOY_DIR%
echo ========================================================
echo.
node infra/deploy/windows-deploy.mjs
if errorlevel 1 (
    echo.
    echo [LOI] Cap nhat Production that bai! Xem chi tiet loi phia tren.
) else (
    echo.
    echo [OK] Da cap nhat & kich hoat Production thanh cong!
)
echo.
pause
