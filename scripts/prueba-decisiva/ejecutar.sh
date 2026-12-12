#!/bin/bash
# Ejecuta uno de estos guiones con Windows PowerShell 5.1 y enseña bien los acentos en Git Bash.
#   bash ejecutar.sh probar-rondas.ps1 "-Solo 'buena'"
cd "$(dirname "$0")" || exit 9
guion="$1"; shift
powershell.exe -NoProfile -Command "[Console]::OutputEncoding = [Text.Encoding]::UTF8; & ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path (Get-Location).ProviderPath '$guion')))) $*; exit \$LASTEXITCODE"
codigo=$?
echo "[salida $codigo]"
exit $codigo
