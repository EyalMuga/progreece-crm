@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env >nul
  echo נוצר קובץ .env - פתחו אותו, שנו את BRIDGE_TOKEN לסיסמה ארוכה, ושמרו. ואז הריצו שוב.
  notepad .env
  exit /b
)
if not exist node_modules (
  echo מתקין...
  call npm install --no-audit --no-fund
)
echo שרת הוואטסאפ של ה-CRM רץ. לא לסגור את החלון הזה.
node server.mjs
pause
