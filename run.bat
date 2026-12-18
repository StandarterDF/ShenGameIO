@echo off
setlocal
cd /d "%~dp0"
title SHENZHEN SOLITAIRE

rem Find a working Python 3.8+ interpreter. The py launcher is preferred when it
rem actually works; a broken launcher entry is skipped automatically.
set "PY_CMD="
py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>nul
if not errorlevel 1 set "PY_CMD=py -3"
if not defined PY_CMD (
    python -c "import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>nul
    if not errorlevel 1 set "PY_CMD=python"
)
if not defined PY_CMD (
    python3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)" >nul 2>nul
    if not errorlevel 1 set "PY_CMD=python3"
)
if not defined PY_CMD (
    echo.
    echo Python 3.8 or newer was not found in PATH.
    echo Install Python 3 from https://www.python.org/ and run this file again.
    echo.
    pause
    exit /b 1
)

%PY_CMD% server.py %*

if errorlevel 1 (
    echo.
    echo The server stopped with an error. See the message above.
    pause
)
endlocal
