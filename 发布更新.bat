@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "GIT_EXE=git"
if exist "D:\Git\cmd\git.exe" set "GIT_EXE=D:\Git\cmd\git.exe"
if exist "C:\Program Files\Git\cmd\git.exe" set "GIT_EXE=C:\Program Files\Git\cmd\git.exe"

echo ========================================
echo    DailyLog 程序发布更新（推送到 GitHub）
echo ========================================
echo.

if not exist ".git" (
    echo [错误] 当前目录尚未初始化 Git 仓库。
    pause
    exit /b 1
)

REM 检查是否已绑定 origin 远程仓库
set "REMOTE_URL="
for /f "delims=" %%i in ('"%GIT_EXE%" remote get-url origin 2^>nul') do set "REMOTE_URL=%%i"

if "!REMOTE_URL!"=="" (
    echo 尚未绑定【程序仓库】的 GitHub 地址（注意：请使用单独的程序仓库，与 records 日记仓库分开）。
    echo 例如：https://github.com/你的用户名/dailylog-app.git
    echo.
    set /p "REMOTE_URL=请粘贴程序仓库 HTTPS 地址后回车: "
    if "!REMOTE_URL!"=="" (
        echo 已取消。
        pause
        exit /b 1
    )
    "%GIT_EXE%" remote add origin "!REMOTE_URL!"
    if errorlevel 1 (
        echo [错误] 绑定远程仓库失败，请检查地址是否正确。
        pause
        exit /b 1
    )
    echo 已绑定程序仓库: !REMOTE_URL!
    echo.
)

REM 检查是否有改动
set "HAS_CHANGES="
for /f "delims=" %%i in ('"%GIT_EXE%" status --porcelain') do set "HAS_CHANGES=1"

if defined HAS_CHANGES (
    echo 检测到以下程序文件变更：
    "%GIT_EXE%" status -s
    echo.
    set "COMMIT_MSG="
    set /p "COMMIT_MSG=请输入本次更新说明（直接回车使用默认时间）: "
    if "!COMMIT_MSG!"=="" (
        for /f "tokens=1-2 delims= " %%a in ('powershell -NoProfile -Command "Get-Date -Format 'yyyy-MM-dd HH:mm'"') do set "NOW_TS=%%a %%b"
        set "COMMIT_MSG=update: !NOW_TS!"
    )
    "%GIT_EXE%" add -A
    "%GIT_EXE%" commit -m "!COMMIT_MSG!"
    if errorlevel 1 (
        echo [错误] 提交失败。
        pause
        exit /b 1
    )
) else (
    echo 本地程序没有新的未提交改动，将直接检查推送状态...
)

echo.
echo 正在推送到 GitHub...
"%GIT_EXE%" branch -M main
"%GIT_EXE%" push -u origin main
if errorlevel 1 (
    echo.
    echo [提示] 推送失败，请检查网络连接或 GitHub 登录授权。
    pause
    exit /b 1
)

echo.
echo [完成] 最新版 DailyLog 程序已发布到 GitHub！
echo 在其他电脑上双击「更新程序.bat」即可自动同步升级。
echo.
pause
