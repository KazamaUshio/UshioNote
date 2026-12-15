#Requires -Version 5.1
<#
.SYNOPSIS
  personal-kb 研发调试一键关闭：释放端口 1420/9222、终止 personal-kb.exe、
  清理本项目残留的 node/vite 进程。

.DESCRIPTION
  清理顺序：
    1) 端口 1420（Vite）/ 9222（WebView2 CDP）上的进程 -> 按 PID taskkill /T 级联终止
    2) personal-kb.exe（Tauri WebView2 应用）
    3) 本项目相关 node.exe（按命令行包含项目根目录精确过滤，不误杀其他项目的 node）
  之后复查端口是否已释放。
  可被 dev-start.ps1 以 -Quiet 调用，作为启动前的前置清理。

.PARAMETER Quiet
  静默模式：不打印标题横幅，只输出清理结果。
#>
[CmdletBinding()]
param(
    [switch]$Quiet
)

$ErrorActionPreference = "Continue"

$ScriptDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir   # scripts/ 的父目录 = 项目根

if (-not $Quiet) {
    Write-Host "==> 关闭 personal-kb 研发环境" -ForegroundColor Cyan
    Write-Host "    项目根: $ProjectRoot" -ForegroundColor DarkGray
}

$script:Cleaned = @()

function Kill-PidTree {
    param([int]$procId, [string]$label)
    if ($procId -le 0) { return }
    taskkill /PID $procId /T /F *> $null
    if ($LASTEXITCODE -ne 0) {
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
    }
    $script:Cleaned += "$label (PID $procId)"
}

function Get-PidsOnPort {
    param([int]$port)
    $pids = @()
    try {
        $conns = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue |
                 Where-Object { $_.State -in @('Listen', 'Established', 'TimeWait') }
        if ($conns) {
            $pids = @($conns | ForEach-Object { $_.OwningProcess } |
                     Where-Object { $_ -gt 0 } | Sort-Object -Unique)
        }
    } catch {
        # 兜底：netstat -ano 解析 "TCP    0.0.0.0:1420 ...  28960"
        foreach ($line in (netstat -ano | Select-String ":$port\b")) {
            $t = ($line.Line -split '\s+') | Where-Object { $_ }
            if ($t.Count -ge 5 -and $t[4] -match '^\d+$' -and [int]$t[4] -gt 0) {
                $pids += [int]$t[4]
            }
        }
        $pids = @($pids | Sort-Object -Unique)
    }
    return $pids
}

# ---------- 1) 端口 1420 / 9222 ----------
foreach ($port in @(1420, 9222)) {
    $pids = Get-PidsOnPort $port
    if ($pids.Count -eq 0) {
        if (-not $Quiet) { Write-Host "    端口 $port 空闲" -ForegroundColor DarkGray }
    } else {
        foreach ($procId in $pids) {
            $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
            $label = if ($p) { "端口 ${port} ($($p.ProcessName))" } else { "端口 ${port}" }
            Kill-PidTree $procId $label
        }
    }
}

# ---------- 2) personal-kb.exe ----------
$kbProcs = @(Get-Process -Name 'personal-kb' -ErrorAction SilentlyContinue)
if ($kbProcs.Count -eq 0) {
    if (-not $Quiet) { Write-Host "    personal-kb.exe 未运行" -ForegroundColor DarkGray }
} else {
    foreach ($p in $kbProcs) { Kill-PidTree $p.Id 'personal-kb.exe' }
}

# ---------- 3) 本项目 node/vite 残留（命令行含项目根目录） ----------
$myNodes = @(
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*$ProjectRoot*" }
)
if ($myNodes.Count -eq 0) {
    if (-not $Quiet) { Write-Host "    无本项目 node/vite 残留" -ForegroundColor DarkGray }
} else {
    foreach ($n in $myNodes) {
        $kind = if ($n.CommandLine -match 'vite') { 'vite' } else { 'node' }
        Kill-PidTree $n.ProcessId "$kind.exe"
    }
}

# ---------- 复查 + 汇总 ----------
Start-Sleep -Milliseconds 500
$left = @()
foreach ($port in @(1420, 9222)) {
    $still = Get-PidsOnPort $port
    if ($still.Count -gt 0) { $left += "端口 ${port} (PID $($still -join ','))" }
}

if (-not $Quiet) {
    Write-Host ""
    if ($script:Cleaned.Count -gt 0) {
        Write-Host "[清理完成] 已终止：" -ForegroundColor Green
        foreach ($c in $script:Cleaned) { Write-Host "  - $c" -ForegroundColor Green }
    } else {
        Write-Host "[清理完成] 无残留（端口 1420/9222 空闲、无 personal-kb.exe、无本项目 node）" -ForegroundColor Green
    }
    if ($left.Count -gt 0) {
        Write-Host "!! 仍被占用：$($left -join '；')（可能为非本项目进程，请人工确认）" -ForegroundColor Red
    }
}
