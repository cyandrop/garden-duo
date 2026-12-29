@echo off
setlocal
pushd "%~dp0"
where python.exe >nul 2>nul
if not errorlevel 1 (
    python.exe -c "import sys;sys.exit(sys.version_info[:2] < (3,9))" >nul 2>nul
    if not errorlevel 1 goto python
)
where py.exe >nul 2>nul
if not errorlevel 1 goto py
echo Python 3.9 or newer is required for the local AI bridge.
echo To play with the built-in partner, just open index.html.
pause
popd
exit /b 1
:python
python.exe -B "bridge\server.py" %*
goto done
:py
py.exe -3 -B "bridge\server.py" %*
:done
if errorlevel 1 pause
popd
endlocal
