@echo off
rem Abre o MarkEdit numa janela de aplicativo (sem barra de navegador)
start "" powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0tools\markedit.ps1"
