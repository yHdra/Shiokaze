@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
if not exist "Kazusa\apps\kazusa\world\openclaw.json" (
  echo No installed world. For a new game use Start.cmd.
  goto end
)
node tools\upgrade-personas.mjs "Kazusa\apps\kazusa\world" || goto end
choice /C YN /N /M "Game stopped and copy made? Update unchanged files only [Y/N]? "
if not "%errorlevel%"=="1" goto end
node tools\upgrade-personas.mjs "Kazusa\apps\kazusa\world" --apply
:end
popd
pause
