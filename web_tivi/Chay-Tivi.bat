@echo off
rem Mo Tivi (ban web) o cua so rieng, khong thanh dia chi. Can Microsoft Edge hoac Google Chrome.
set "DIR=%~dp0"
set "URL=file:///%DIR:\=/%index.html"
where msedge >nul 2>nul && (start "" msedge --app="%URL%" & exit /b)
where chrome >nul 2>nul && (start "" chrome --app="%URL%" & exit /b)
start "" "%DIR%index.html"
