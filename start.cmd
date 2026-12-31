@echo off
setlocal
cd /d "%~dp0"
set "npm_config_cache=%CD%/.cache/npm"
set "PLAYWRIGHT_BROWSERS_PATH=%CD%\.cache\playwright"
where py >nul 2>nul || (echo Install Python 3. & pause & exit /b 1)
where npm >nul 2>nul || (echo Install Node.js LTS. & pause & exit /b 1)
if not exist ".venv\Scripts\python.exe" py -3 -m venv .venv
if errorlevel 1 goto error
".venv\Scripts\python.exe" scripts\setup.py
if errorlevel 1 goto error
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start "" http://127.0.0.1:8000"
echo XI Studio: http://127.0.0.1:8000
cd backend
"..\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
if errorlevel 1 goto error
exit /b 0
:error
echo Startup failed. See the error above.
pause
exit /b 1
