@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 goto nonode
if exist .env goto deps
rem הפעלה ראשונה: נוצר קובץ .env עם סיסמה אקראית לחיבור ה-CRM
node -e "const fs=require('fs');const t=require('crypto').randomBytes(24).toString('base64url');fs.writeFileSync('.env',fs.readFileSync('.env.example','utf8').replace(/^BRIDGE_TOKEN=.*$/m,'BRIDGE_TOKEN='+t).replace(/^PUBLIC_URL=.*$/m,'PUBLIC_URL='))"
:deps
if exist node_modules goto run
echo מתקין רכיבים, פעם אחת בלבד...
call npm install --no-audit --no-fund
:run
rem אם שרת ישן עוד רץ ברקע ותופס את הפורט, סוגרים אותו (רק אם זה node)
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":3100 .*LISTENING"') do (
  tasklist /fi "PID eq %%p" | find /i "node.exe" >nul && taskkill /F /PID %%p >nul && echo נסגר שרת ישן שרץ ברקע.
)
timeout /t 2 /nobreak >nul
echo שרת הוואטסאפ של אבלון רץ. לא לסגור את החלון הזה.
node server.mjs
pause
exit /b
:nonode
echo חסר Node.js. מתקינים מ-nodejs.org ומריצים שוב.
pause
