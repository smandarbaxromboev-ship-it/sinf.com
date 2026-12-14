@echo off
chcp 65001 >nul
title Sinfdosh (2026-2027)
cd /d "%~dp0"
echo Запускаем Sinfdosh... Подождите 8-12 секунд.
start "" cmd /c "timeout /t 10 >nul & start http://localhost:3000"
call npm.cmd run dev
pause
