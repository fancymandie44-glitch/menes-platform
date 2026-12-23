@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0command\scripts\start-local.ps1"
if errorlevel 1 (
  echo.
  echo Le demarrage local a echoue. Lisez le message ci-dessus.
)
pause
