@echo off
cd /d "%~dp0"
echo Starting Service Pulse (weekly report + theme picker)...
echo Open http://127.0.0.1:8000/ in your browser. Close this window to stop.
start "" http://127.0.0.1:8000/
where py >nul 2>nul && (py -3 -m http.server 8000) || (python -m http.server 8000)
pause
