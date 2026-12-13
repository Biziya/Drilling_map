# Runs every check a change must pass before a PR, in one go:
# frontend lint, typecheck, tests and build, then the backend build and tests.
# Stops at the first failure. Run from anywhere: .\check.ps1
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

function Invoke-Step([string]$name, [string]$dir, [scriptblock]$command) {
  Write-Host "`n== $name" -ForegroundColor Cyan
  Push-Location (Join-Path $root $dir)
  try {
    & $command
    if ($LASTEXITCODE -ne 0) { throw "$name failed (exit code $LASTEXITCODE)" }
  } finally {
    Pop-Location
  }
}

Invoke-Step 'Frontend: lint, typecheck, tests, build' 'frontend' { npm run check }
Invoke-Step 'Backend: build' 'backend' { dotnet build --nologo }
Invoke-Step 'Backend: tests' '.' { dotnet test tests/backend.Tests --nologo }

Write-Host "`nAll checks passed." -ForegroundColor Green
