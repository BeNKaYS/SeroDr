@echo off
REM SeroDr - Windows kurulum. Cift tikla; asil isi SeroDr-Kur.ps1 yapar.
chcp 65001 >nul
setlocal
set "PS1=%~dp0SeroDr-Kur.ps1"
if not exist "%PS1%" (
  echo SeroDr-Kur.ps1 bulunamadi. Bu dosyayi SeroDr klasorunun icinden calistir.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%"
exit /b %ERRORLEVEL%
