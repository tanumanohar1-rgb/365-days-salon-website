@echo off
title 365 Days Salon - Server
color 0E
cd /d "%~dp0"
echo.
echo   Starting 365 Days Salon website and database server...
echo   Keep this window open while using the website and admin dashboard.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port 3650 -OpenBrowser
pause
