@echo off
chcp 65001 >nul
setlocal EnableExtensions

title 超合金战记 III - M7 手机局域网真机试玩服务

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js 环境，请确认 node 已加入系统 PATH。
  pause
  exit /b 1
)

cd /d "%~dp0"
node "%~dp0swf2es-web\scripts\serve-lan.mjs"
if errorlevel 1 (
  echo.
  echo [错误] 服务异常退出，请查看上方提示信息。
  pause
  exit /b 1
)
