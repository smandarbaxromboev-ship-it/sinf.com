@echo off
chcp 65001 >nul
title Sinfdosh
cd /d "%~dp0"
echo Запускаем Sinfdosh... Подождите 10-20 секунд.
start "" cmd /c "timeout /t 15 >nul & start https://onrender.com"
call npm.cmd run dev
pause
