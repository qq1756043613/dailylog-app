@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "GIT_EXE=git"
if exist "D:\Git\cmd\git.exe" set "GIT_EXE=D:\Git\cmd\git.exe"
if exist "C:\Program Files\Git\cmd\git.exe" set "GIT_EXE=C:\Program Files\Git\cmd\git.exe"

echo ========================================
echo      DailyLog 自动同步升级程序
echo ========================================
echo.

if not exist ".git" (
    echo [错误] 当前目录不是通过 Git 管理的程序目录。
    pause
    exit /b 1
)

echo [1/3] 正在安全关闭运行中的 DailyLog（不会影响你的日记数据）...
if exist "app\DailyLog.exe" (
    "app\DailyLog.exe" --stop >nul 2>&1
)
timeout /t 1 /nobreak >nul
taskkill /IM DailyLog.exe /F >nul 2>&1
timeout /t 1 /nobreak >nul

echo [2/3] 正在从 GitHub 拉取最新版程序...
"%GIT_EXE%" pull --ff-only origin main
if errorlevel 1 (
    echo.
    echo [警告] 快速合并失败，尝试 rebase 拉取...
    "%GIT_EXE%" pull --rebase origin main
    if errorlevel 1 (
        echo.
        echo [错误] 拉取更新失败，请检查网络或本地是否有手动修改冲突。
        pause
        exit /b 1
    )
)

echo [3/3] 更新完成，正在重新启动 DailyLog...
start "" "%~dp0app\DailyLog.exe"

echo.
echo [完成] 已成功升级到最新版本！
timeout /t 2 /nobreak >nul
