@echo off
chcp 65001 >nul
rem כתובת https זמנית למחשב הזה, כדי שה-CRM בענן יגיע לשרת.
set "CF=cloudflared"
where cloudflared >nul 2>&1
if not errorlevel 1 goto run
set "CF=%ProgramFiles(x86)%\cloudflared\cloudflared.exe"
if exist "%CF%" goto run
set "CF=%ProgramFiles%\cloudflared\cloudflared.exe"
if exist "%CF%" goto run
echo מתקין את cloudflared, פעם אחת בלבד...
winget install -e --id Cloudflare.cloudflared
set "CF=%ProgramFiles(x86)%\cloudflared\cloudflared.exe"
if exist "%CF%" goto run
set "CF=%ProgramFiles%\cloudflared\cloudflared.exe"
:run
echo.
echo מעתיקים את הכתובת https://....trycloudflare.com שתופיע למטה ומדביקים ב-CRM, בהגדרות ← וואטסאפ.
echo לא לסגור את החלון הזה.
echo.
"%CF%" tunnel --url http://localhost:3100
pause
