$ErrorActionPreference = 'Stop'

if (-not (Test-Path '.\package.json')) {
  throw 'Folder ini bukan root project: package.json tidak ditemukan. Pindah ke folder project yang berisi package.json lalu ulangi.'
}

Write-Host '1/3 Pemeriksaan sintaks...' -ForegroundColor Cyan
npm run check
if ($LASTEXITCODE -ne 0) { throw 'Pemeriksaan sintaks gagal.' }

Write-Host '2/3 Tes API...' -ForegroundColor Cyan
npm run test:api
if ($LASTEXITCODE -ne 0) { throw 'Tes API gagal.' }

Write-Host '3/3 Build frontend...' -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Build frontend gagal.' }

Write-Host 'Semua pemeriksaan berhasil. Ini bukan pengganti uji deployment/keamanan produksi.' -ForegroundColor Green
