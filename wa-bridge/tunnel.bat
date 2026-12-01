@echo off
chcp 65001 >nul
rem כתובת https זמנית למחשב הזה, כדי שה-CRM בענן יגיע לשרת. דורש cloudflared: winget install Cloudflare.cloudflared
echo מעתיקים את הכתובת https://....trycloudflare.com שתופיע למטה ומדביקים ב-CRM, בהגדרות ← וואטסאפ.
cloudflared tunnel --url http://localhost:3100
