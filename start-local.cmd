@echo off
cd /d "%~dp0"
if not exist ".next\BUILD_ID" (
  echo Building production bundle...
  call npm.cmd run build
  if errorlevel 1 (
    echo Build failed. Please inspect the error above.
    pause
    exit /b 1
  )
)
echo.
echo Starting Xtreme Cardz Inventory locally...
echo Local browser:  http://localhost:3000
for /f "delims=" %%i in ('node -e "const os=require('os');const ip=Object.values(os.networkInterfaces()).flat().find(i=>i&&i.family==='IPv4'&&!i.internal);console.log(ip?ip.address:'localhost')"') do (
  echo Office network: http://%%i:3000
)
echo Local database: %~dp0.local-data\inventory.db
echo.
call npm.cmd run start:local
if errorlevel 1 (
  echo.
  echo Server stopped or port 3000 is already in use.
  pause
)
