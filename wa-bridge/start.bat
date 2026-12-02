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
echo שרת הוואטסאפ של אבלון רץ. לא לסגור את החלון הזה.
node server.mjs
pause
exit /b
:nonode
echo חסר Node.js. מתקינים מ-nodejs.org ומריצים שוב.
pause
