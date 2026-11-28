<#
.SYNOPSIS
    Chạy toàn bộ môi trường dev: docker compose (postgres, redis, rabbitmq, rustfs, seq, agent),
    Identity + Api + Worker (qua backend/run-dev.ps1) và frontend (npm run dev), mỗi host một cửa sổ.

.EXAMPLE
    .\run-all.ps1                  # tất cả, agent ở cổng 8000
    .\run-all.ps1 -AgentPort 8001  # cổng 8000 đã bận
    .\run-all.ps1 -NoAgent         # không chạy agent AI (chat/báo cáo AI sẽ lỗi 503)
    .\run-all.ps1 -Stop            # tắt frontend, các host .NET và container (giữ dữ liệu)
#>
param(
    [int]$AgentPort = 8000,
    [switch]$NoAgent,
    [switch]$Stop
)

# Không dùng ErrorActionPreference=Stop: docker/npm ghi tiến trình ra stderr, PowerShell 5.1 sẽ coi là lỗi. Kiểm $LASTEXITCODE.
$root = $PSScriptRoot
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'

function Stop-Frontend {
    Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
        Where-Object { $_.CommandLine -like "*$frontend*vite*" } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Test-PortBusy([int]$port) {
    [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

if ($Stop) {
    Stop-Frontend
    & (Join-Path $backend 'run-dev.ps1') -Stop
    docker compose -f (Join-Path $backend 'docker-compose.yml') --profile agent stop
    Write-Host 'Đã tắt toàn bộ (dữ liệu trong volume vẫn giữ).' -ForegroundColor Yellow
    return
}

docker info --format '{{.ServerVersion}}' 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Docker chưa chạy. Mở Docker Desktop rồi chạy lại.' -ForegroundColor Red
    exit 1
}

# Identity chỉ chấp nhận redirect về http://localhost:5173, nên frontend không được đổi cổng.
Stop-Frontend
if (Test-PortBusy 5173) {
    Write-Host 'Cổng 5173 đang bị chương trình khác chiếm; tắt nó rồi chạy lại.' -ForegroundColor Red
    exit 1
}

# Container agent và các host .NET (đọc .env kiểu NoClobber) cùng dùng cổng này.
$env:AGENT_PORT = "$AgentPort"
$env:Agent__BaseUrl = "http://localhost:$AgentPort"

# agent/ là git submodule: clone thiếu --recurse-submodules thì thư mục rỗng.
if (-not $NoAgent -and -not (Test-Path (Join-Path $PSScriptRoot 'agent/Dockerfile'))) {
    Write-Host 'Lấy mã AI Agent (git submodule update --init agent)...' -ForegroundColor Cyan
    git -C $PSScriptRoot submodule update --init agent
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Không lấy được agent/ (bản ZIP không có .git?). Clone bằng git hoặc chạy với -NoAgent.' -ForegroundColor Red
        exit 1
    }
}

$profileArgs = if ($NoAgent) { @() } else { @('--profile', 'agent') }
Write-Host 'Khởi động container (chờ healthy)...' -ForegroundColor Cyan
docker compose -f (Join-Path $backend 'docker-compose.yml') @profileArgs up -d --wait
if ($LASTEXITCODE -ne 0) {
    Write-Host 'docker compose lỗi, xem: docker compose logs' -ForegroundColor Red
    exit $LASTEXITCODE
}

& (Join-Path $backend 'run-dev.ps1') -Worker
if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
    Write-Host 'Cài package frontend...' -ForegroundColor Cyan
    npm --prefix $frontend install
}
Write-Host 'Khởi động frontend (http://localhost:5173)...' -ForegroundColor Cyan
$command = "`$Host.UI.RawUI.WindowTitle = 'ProfitBrain.Frontend'; npm run dev"
Start-Process powershell -WorkingDirectory $frontend -ArgumentList '-NoExit', '-Command', $command | Out-Null

Write-Host ''
Write-Host 'Đã chạy:' -ForegroundColor Green
Write-Host '  App       http://localhost:5173  (admin@profitbrain.local, mật khẩu = Seed__AdminPassword trong backend/.env)'
Write-Host '  Identity  https://localhost:5001'
Write-Host '  Api       https://localhost:5002/swagger'
Write-Host '  Seq (log) http://localhost:5380'
if (-not $NoAgent) { Write-Host "  Agent AI  http://localhost:$AgentPort" }
Write-Host 'Tắt tất cả: .\run-all.ps1 -Stop' -ForegroundColor Green
