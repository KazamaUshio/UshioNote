#Requires -Version 5.1
<#
.SYNOPSIS
  personal-kb 研发调试一键启动：环境准备 -> 清理残留 -> 预构建 cargo -> tauri dev
  （Vite :1420 + Rust 热重载 + 应用窗口弹出）。

.DESCRIPTION
  流程：
    1) 设置 dev-deps 环境（RUSTUP_HOME / CARGO_HOME / RUSTUP_TOOLCHAIN / node PATH）
    2) 前置清理（调用 dev-stop.ps1 -Quiet）：释放端口 1420/9222、终止 personal-kb.exe、清本项目 node 残留
    3) 预构建 cargo（src-tauri），消除 tauri dev 期间重链接 DLL 触发 vite EBUSY 的竞态
    4) 启动 `npm.cmd run tauri dev`：
       - 默认在当前窗口运行，日志实时可见（Ctrl+C 停止）；
       - 或 -NewWindow 在新窗口运行，当前窗口轮询 Vite :1420 就绪后返回。

.PARAMETER NewWindow
  在新 PowerShell 窗口运行 tauri dev（dev 日志留在新窗口），当前窗口等到 Vite :1420 返回 200 后提示就绪。

.PARAMETER SkipCargoBuild
  跳过预构建 cargo（确认 src-tauri/target 已最新时可加速启动；一般不使用）。
#>
[CmdletBinding()]
param(
    [switch]$NewWindow,
    [switch]$SkipCargoBuild
)

$ErrorActionPreference = "Stop"

$ScriptDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir   # scripts/ 的父目录 = 项目根

# dev-deps 固定路径（本项目依赖全部在 E:\dev-deps）
$NodeDir  = "E:\dev-deps\runtimes\nodejs\nodejs-24.19.0"
$CargoBin = "E:\dev-deps\toolchains\rust\cargo\bin\cargo.exe"

# ---------- 0) 环境 ----------
$env:RUSTUP_HOME      = "E:\dev-deps\toolchains\rust\rustup"
$env:CARGO_HOME       = "E:\dev-deps\toolchains\rust\cargo"
$env:RUSTUP_TOOLCHAIN = "stable-x86_64-pc-windows-msvc"
$env:PATH             = "$NodeDir;" + $env:PATH

# CDP 调试口（研发调试用）：真实 WebView2 暴露 9222，供 Playwright / DevTools 直连
# （根 README「CDP 原生 smoke」依赖此端口；不需要可注释下面两行）
if ($env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -notmatch 'remote-debugging-port') {
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9222"
}

Write-Host "==> personal-kb 研发环境启动" -ForegroundColor Cyan
Write-Host "    项目根: $ProjectRoot" -ForegroundColor DarkGray
if ($env:PERSONAL_KB_ROOT) {
    Write-Host "    知识库: $env:PERSONAL_KB_ROOT (PERSONAL_KB_ROOT 覆盖)" -ForegroundColor DarkGray
}

# ---------- 1) 前置清理（避免端口占用 / 残留 exe 锁 DLL） ----------
Write-Host "==> [1/4] 清理残留（端口 1420/9222 + personal-kb.exe + 本项目 node）..." -ForegroundColor Yellow
$stopScript = Join-Path $ScriptDir "dev-stop.ps1"
if (Test-Path $stopScript) {
    & $stopScript -Quiet
} else {
    Write-Host "    (未找到 dev-stop.ps1，跳过前置清理)" -ForegroundColor DarkGray
}

# ---------- 2) 预构建 cargo（learnings：先 build 消 vite EBUSY 竞态） ----------
if ($SkipCargoBuild) {
    Write-Host "==> [2/4] 跳过预构建 cargo (-SkipCargoBuild)" -ForegroundColor DarkGray
} else {
    Write-Host "==> [2/4] 预构建 cargo（消除 vite EBUSY 竞态）..." -ForegroundColor Yellow
    Push-Location (Join-Path $ProjectRoot "src-tauri")
    try {
        & $CargoBin build
        if ($LASTEXITCODE -ne 0) {
            Write-Host "!! 预构建失败 (cargo exit=$LASTEXITCODE)，请检查 Rust 工具链后重试" -ForegroundColor Red
            exit 1
        }
    } finally {
        Pop-Location
    }
}

# ---------- 3/4) 启动 tauri dev ----------
if ($NewWindow) {
    Write-Host "==> [3/4] 在新窗口启动 tauri dev..." -ForegroundColor Green
    # 新窗口继承本脚本的 PATH / RUSTUP_* / CARGO_* 环境；-WorkingDirectory 使其 CWD 落在项目根
    Start-Process -FilePath "powershell.exe" -WorkingDirectory $ProjectRoot `
        -ArgumentList @("-NoExit", "-Command", '"& npm.cmd run tauri dev"')
    Write-Host "==> [4/4] 等待 Vite 就绪 (http://127.0.0.1:1420) ..." -ForegroundColor Yellow

    $ready = $false
    for ($i = 0; $i -lt 120; $i++) {
        try {
            $r = Invoke-WebRequest -Uri "http://127.0.0.1:1420" -UseBasicParsing -TimeoutSec 2
            if ($r.StatusCode -eq 200) { $ready = $true; break }
        } catch { }
        Start-Sleep -Seconds 1
    }
    if ($ready) {
        Write-Host "[就绪] Vite 已响应 200；应用窗口在 Rust 编译完成后弹出（约数秒）" -ForegroundColor Green
        Write-Host "       dev 日志在新窗口；停止请运行 scripts\dev-stop.ps1" -ForegroundColor Cyan
    } else {
        Write-Host "!! 120s 内 Vite 未就绪，请查看新窗口日志；可用 scripts\dev-stop.ps1 清理残留" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "==> [3/4] 启动 tauri dev（当前窗口，日志实时可见，Ctrl+C 停止）..." -ForegroundColor Green
    Write-Host "==> [4/4] Vite 就绪后应用窗口自动弹出；浏览器调试可访问 http://127.0.0.1:1420" -ForegroundColor DarkGray
    & npm.cmd run tauri dev
    Write-Host "tauri dev 已退出 (exit $LASTEXITCODE)" -ForegroundColor DarkGray
    exit $LASTEXITCODE
}
