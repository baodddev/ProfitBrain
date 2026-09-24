<#
.SYNOPSIS
    Chạy môi trường dev: build solution một lần, mở Identity rồi Api (tùy chọn Worker), mỗi host một cửa sổ riêng.

.EXAMPLE
    .\run-dev.ps1            # Identity + Api
    .\run-dev.ps1 -Worker    # thêm Worker
    .\run-dev.ps1 -Stop      # tắt mọi host đang chạy
#>
param(
    [switch]$Worker,
    [switch]$Stop
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$hosts = @('ProfitBrain.Identity', 'ProfitBrain.Api', 'ProfitBrain.Worker')

function Stop-DevHosts {
    Get-Process -Name $hosts -ErrorAction SilentlyContinue | Stop-Process -Force
}

function Wait-Port([int]$port, [int]$timeoutSeconds = 60) {
    $deadline = (Get-Date).AddSeconds($timeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $client = New-Object System.Net.Sockets.TcpClient
        try {
            $client.Connect('localhost', $port)
            return $true
        } catch {
            Start-Sleep -Milliseconds 500
        } finally {
            $client.Dispose()
        }
    }
    return $false
}

function Start-DevHost([string]$project) {
    $command = "`$Host.UI.RawUI.WindowTitle = '$project'; dotnet run --project 'src/$project' --no-build"
    Start-Process powershell -WorkingDirectory $root -ArgumentList '-NoExit', '-Command', $command | Out-Null
}

if ($Stop) {
    Stop-DevHosts
    Write-Host 'Đã tắt các host dev.' -ForegroundColor Yellow
    return
}

# Host còn chạy từ lần trước sẽ khóa file .dll, khiến build lỗi.
Stop-DevHosts

Write-Host 'Đang build solution...' -ForegroundColor Cyan
dotnet build (Join-Path $root 'ProfitBrain.sln') --nologo -v quiet
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Build lỗi, dừng lại.' -ForegroundColor Red
    exit $LASTEXITCODE
}

Write-Host 'Khởi động Identity (https://localhost:5001)...' -ForegroundColor Cyan
Start-DevHost 'ProfitBrain.Identity'

# Api cần discovery document của Identity để kiểm tra token, nên chờ Identity mở cổng trước.
if (-not (Wait-Port 5001)) {
    Write-Host 'Identity không lên sau 60 giây, xem log ở cửa sổ Identity.' -ForegroundColor Red
    exit 1
}

Write-Host 'Khởi động Api (https://localhost:5002/swagger)...' -ForegroundColor Cyan
Start-DevHost 'ProfitBrain.Api'

if ($Worker) {
    Write-Host 'Khởi động Worker...' -ForegroundColor Cyan
    Start-DevHost 'ProfitBrain.Worker'
}

Write-Host 'Xong. Đóng từng cửa sổ hoặc chạy .\run-dev.ps1 -Stop để tắt.' -ForegroundColor Green
