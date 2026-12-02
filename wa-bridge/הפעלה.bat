@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem פותח שני חלונות: השרת, והכתובת שה-CRM מתחבר אליה
start "שרת הוואטסאפ של אבלון" cmd /k start.bat
timeout /t 5 /nobreak >nul
start "כתובת לחיבור (tunnel)" cmd /k tunnel.bat
