@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
echo ============================
echo   COMMIT AUTOMATICO GIT
echo ============================
echo.

set /p mensagem=Digite a descricao do commit: 

if "!mensagem!"=="" (
    echo [ERRO] Mensagem nao pode ser vazia!
    pause
    exit /b 1
)

git add .
git commit -m "!mensagem!"
if errorlevel 1 (
    echo.
    echo [ERRO] Nao foi possivel criar o commit (verifique se ha alteracoes).
    pause
    exit /b 1
)

git push
if errorlevel 1 (
    echo.
    echo [ERRO] O commit foi criado localmente, mas FALHOU ao subir (git push).
    pause
    exit /b 1
)

echo.
echo Commit enviado com sucesso!
pause