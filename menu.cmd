@echo off
rem Abre el menu local de VTP (Windows). Acepta las mismas opciones que el menu:
rem   menu.cmd            menu interactivo
rem   menu.cmd status     una opcion directa (menu.cmd list las muestra todas)
rem Si no hay Node.js, intenta cargarlo desde fnm o lo instala con winget.
setlocal
cd /d "%~dp0"

rem Acentos y simbolos del menu en la consola (UTF-8).
chcp 65001 >nul 2>nul

rem Agrega la ruta por defecto de fnm al PATH si existe
if exist "%APPDATA%\fnm\aliases\default\node.exe" (
  set "PATH=%APPDATA%\fnm\aliases\default;%PATH%"
)
if exist "%LOCALAPPDATA%\fnm_multishells" (
  for /d %%D in ("%LOCALAPPDATA%\fnm_multishells\*") do (
    if exist "%%D\node.exe" set "PATH=%%D;%PATH%"
  )
)
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"

where node >nul 2>nul
if errorlevel 1 (
  echo No encuentro Node.js. Lo instalo con winget...
  where winget >nul 2>nul
  if errorlevel 1 (
    echo No hay winget en este equipo. Instala Node.js desde https://nodejs.org y vuelve a abrir este archivo.
    pause
    exit /b 1
  )
  winget install -e --id OpenJS.NodeJS.24 --accept-package-agreements --accept-source-agreements
  if errorlevel 1 (
    echo No se pudo instalar Node.js. Instalalo desde https://nodejs.org y vuelve a abrir este archivo.
    pause
    exit /b 1
  )
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
  where node >nul 2>nul
  if errorlevel 1 (
    echo Node.js se instalo, pero esta ventana aun no lo ve. Cierrala y abre menu.cmd otra vez.
    pause
    exit /b 1
  )
)
node "%~dp0infrastructure\scripts\menu.mjs" %*
set "CODE=%ERRORLEVEL%"
rem Con doble clic la ventana se cerraria sola: deja leer el error.
if not "%CODE%"=="0" pause
exit /b %CODE%
