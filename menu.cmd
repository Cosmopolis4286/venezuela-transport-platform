@echo off
rem Abre el menu local de VTP. Si no hay Node.js, intenta cargarlo desde fnm o lo instala con winget.
setlocal
cd /d "%~dp0"

rem Agrega la ruta por defecto de fnm al PATH si existe
if exist "%APPDATA%\fnm\aliases\default\node.exe" (
  set "PATH=%APPDATA%\fnm\aliases\default;%PATH%"
)
if exist "%LOCALAPPDATA%\fnm_multishells" (
  for /d %%D in ("%LOCALAPPDATA%\fnm_multishells\*") do (
    if exist "%%D\node.exe" set "PATH=%%D;%PATH%"
  )
)

where node >nul 2>nul
if errorlevel 1 (
  echo No encuentro Node.js. Lo instalo con winget...
  winget install -e --id OpenJS.NodeJS.24 --accept-package-agreements --accept-source-agreements
  if errorlevel 1 (
    echo No se pudo instalar Node.js. Instalalo desde https://nodejs.org y vuelve a abrir este archivo.
    pause
    exit /b 1
  )
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
)
node "%~dp0infrastructure\scripts\menu.mjs" %*
if errorlevel 1 pause
