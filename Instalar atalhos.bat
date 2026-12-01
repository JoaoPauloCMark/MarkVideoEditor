@echo off
rem Cria os atalhos "MarkEdit" na Area de Trabalho e no Menu Iniciar (com o icone do app)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\markedit.ps1" -Instalar
pause
