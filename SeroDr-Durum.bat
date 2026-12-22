@echo off
REM SeroDr Durum - kullanirken olusan gorunum durumunu yedekler / geri yukler.
REM Yedek bu klasorun icindeki durum\ klasorune yazilir; SeroDr klasoruyle birlikte tasinir.
REM Tasinanlar: kenar cubugu ve panel boyutlari, acik duzen, filtreler, alan simgeleri,
REM sabitlemeler, panel tercihleri, pencere boyutu, mod kayitlari.
REM Tasinmayanlar: alanlarin kendisi, sekmeler ve terminaller (herdr-core'da yasar).
REM Not: yollar "(...)" bloklarinin icinde kullanilmaz; "C:\Users\Ali (Is)" gibi yollar bloklari bozar.
chcp 65001 >nul
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
if "%SCRIPT_DIR:~-1%"=="\" set "SCRIPT_DIR=%SCRIPT_DIR:~0,-1%"
set "HERDR_HOME=%USERPROFILE%\.config\herdr-app"
if defined HERDR_APP_HOME set "HERDR_HOME=%HERDR_APP_HOME%"
set "STORE=%SCRIPT_DIR%\durum"
set "BACKUPS=%USERPROFILE%\.serodr-backups"

cls
echo ==========================================
echo   SeroDr Durum - Yedekle / Geri Yukle
echo ==========================================
echo.
echo Herdr : %HERDR_HOME%
echo Yedek : %STORE%
echo.
echo   1) Yedekle     (bu bilgisayardaki gorunum durumunu SeroDr klasorune al)
echo   2) Geri yukle  (SeroDr klasorundeki durumu Herdr'a uygula)
echo.
choice /C 12Q /N /M "Secim (1/2, cikis Q): "
if errorlevel 3 goto iptal
if errorlevel 2 goto geri
if errorlevel 1 goto yedekle
goto iptal

REM ---------------------------------------------------------------- Yedekle
:yedekle
if exist "%HERDR_HOME%\" goto yedekle_basla
echo Herdr klasoru bulunamadi: %HERDR_HOME%
goto son

:yedekle_basla
call :damga
set "TMPSTORE=%STORE%.yeni-%STAMP%"
mkdir "%TMPSTORE%" 2>nul
call :kopyala "%HERDR_HOME%" "%TMPSTORE%"
echo %DATE% %TIME%> "%TMPSTORE%\TARIH.txt"
REM Eski yedek silinmez: %USERPROFILE%\.serodr-backups altina tasinir
set "OLD="
if not exist "%STORE%\" goto yedekle_yerlestir
set "OLD=%BACKUPS%\durum-eski-%STAMP%"
if not exist "%BACKUPS%\" mkdir "%BACKUPS%"
REM robocopy farkli diskler arasinda da tasir; bos kalan kaynak klasor ayrica kaldirilir
robocopy "%STORE%" "%OLD%" /E /MOVE /NFL /NDL /NJH /NJS /NP >nul
if exist "%STORE%\" rmdir "%STORE%" 2>nul
if not exist "%STORE%\" goto yedekle_yerlestir
echo.
echo [HATA] Eski yedek tasinamadi: %STORE%
echo        Yeni yedek burada kaldi: %TMPSTORE%
goto son

:yedekle_yerlestir
REM Ayni klasorde oldugu icin basit move yeterli
move "%TMPSTORE%" "%STORE%" >nul
if exist "%STORE%\TARIH.txt" goto yedekle_tamam
echo.
echo [HATA] Yedek yerine konamadi. Gecici yedek burada: %TMPSTORE%
goto son

:yedekle_tamam
echo.
echo [OK] Durum yedeklendi: %STORE%
if defined OLD echo      Bir onceki yedek: %OLD%
goto son

REM ------------------------------------------------------------- Geri yukle
:geri
if exist "%STORE%\" goto geri_basla
echo Yedek bulunamadi: %STORE%
echo Once eski bilgisayarda/kurulumda "1) Yedekle" calistir.
goto son

:geri_basla
set "TARIH=bilinmiyor"
if exist "%STORE%\TARIH.txt" set /p TARIH=<"%STORE%\TARIH.txt"
echo Yedek tarihi: %TARIH%

:herdr_kontrol
call :herdr_acik
if errorlevel 1 goto geri_uygula
echo.
echo Herdr penceresi acik. Herdr kapanirken bu dosyalarin uzerine yazar.
echo Herdr'i kapat, sonra bir tusa bas. Iptal icin bu pencereyi kapat.
pause >nul
goto herdr_kontrol

:geri_uygula
if not exist "%HERDR_HOME%\" mkdir "%HERDR_HOME%"
REM Su anki durumu ezmeden once %USERPROFILE%\.serodr-backups altina al
call :damga
set "SAFETY=%BACKUPS%\durum-oncesi-%STAMP%"
mkdir "%SAFETY%" 2>nul
call :kopyala "%HERDR_HOME%" "%SAFETY%"
call :kopyala "%STORE%" "%HERDR_HOME%"
echo.
echo [OK] Durum geri yuklendi. Herdr'i acabilirsin.
echo      Onceki halin: %SAFETY%
goto son

REM ---------------------------------------------------------- Yardimcilar
:kopyala
REM %1 kaynak (Herdr ya da yedek klasoru), %2 hedef klasor
for %%f in (shared.json view.json window.json windows.json) do if exist "%~1\%%f" copy /Y "%~1\%%f" "%~2\" >nul
if exist "%~1\data\" robocopy "%~1\data" "%~2\data" /E /NFL /NDL /NJH /NJS /NP >nul
if exist "%~1\layouts\.state\" robocopy "%~1\layouts\.state" "%~2\layouts\.state" /E /NFL /NDL /NJH /NJS /NP >nul
exit /b 0

:damga
REM Klasor adi icin tarih damgasi; PowerShell yoksa rastgele sayiyla benzersiz yapilir
set "STAMP="
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss" 2^>nul') do set "STAMP=%%i"
if not defined STAMP set "STAMP=%RANDOM%%RANDOM%"
exit /b 0

:herdr_acik
REM errorlevel 0 = Herdr acik, 1 = kapali. Once Herdr'in kendi komutuna sorulur.
where herdr-app >nul 2>nul
if errorlevel 1 goto herdr_acik_islem
herdr-app status >nul 2>nul
if not errorlevel 1 exit /b 0
exit /b 1
:herdr_acik_islem
tasklist /FI "IMAGENAME eq herdr-app.exe" 2>nul | find /I "herdr-app.exe" >nul && exit /b 0
tasklist /FI "IMAGENAME eq Herdr.exe" 2>nul | find /I "Herdr.exe" >nul && exit /b 0
exit /b 1

:iptal
echo Iptal edildi.

:son
echo.
pause
endlocal
