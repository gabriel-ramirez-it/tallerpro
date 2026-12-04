$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$base = Join-Path $raiz "data-dev\tallerpro.sqlite"
if (-not (Test-Path -LiteralPath $base)) {
  throw "Falta la base de desarrollo. Ejecutá primero: node scripts/preparar-desarrollo.js"
}
Set-Location $raiz
& node --env-file-if-exists=.env.development server/index.js
