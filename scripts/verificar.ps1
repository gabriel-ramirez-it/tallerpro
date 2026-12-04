$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $raiz

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
  throw "No se encontró pnpm. Instalalo o ejecutá la verificación desde el entorno de desarrollo configurado."
}

pnpm install --frozen-lockfile
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm run verificar
exit $LASTEXITCODE
