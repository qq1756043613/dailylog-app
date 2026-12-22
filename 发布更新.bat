@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "NODE_EXE=node"
if exist "C:\Program Files\nodejs\node.exe" set "NODE_EXE=C:\Program Files\nodejs\node.exe"
"%NODE_EXE%" "app\app-sync.js" publish
