@echo off
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
set "POWER_SHELL_ARGS="
if /I "%~1"=="--check" (
  set "POWER_SHELL_ARGS=-CheckOnly"
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%setup-local-vision.ps1" %POWER_SHELL_ARGS%
set "RESULT=%ERRORLEVEL%"

if /I not "%~1"=="--check" (
  pause
)
exit /b %RESULT%
