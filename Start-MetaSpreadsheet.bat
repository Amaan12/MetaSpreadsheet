@echo off
title MetaSpreadsheet Local App
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo Node.js is required to run MetaSpreadsheet locally.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installing dependencies for first launch...
    call npm install
    if %errorlevel% neq 0 (
        pause
        exit /b 1
    )
)

if not exist "dist\index.html" (
    echo Building MetaSpreadsheet...
    call npm run build
    if %errorlevel% neq 0 (
        pause
        exit /b 1
    )
)

node scripts\serve.mjs
