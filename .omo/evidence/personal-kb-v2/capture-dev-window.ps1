# tauri dev acceptance: capture window screenshot
# RUN FROM PROJECT ROOT via workdir (avoids hardcoded CJK path - PS 5.1 GBK pitfall)
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$root = (Get-Location).Path
$evd = Join-Path $root ".omo\evidence\personal-kb-v2"
$log = Join-Path $evd "tauri-dev.log"
$errLog = Join-Path $evd "tauri-dev-err.log"

Get-Process -Name personal-kb -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
$conn = Get-NetTCPConnection -LocalPort 1420 -ErrorAction SilentlyContinue
if ($conn) { $conn.OwningProcess | Sort-Object -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } }
Start-Sleep -Seconds 2

$p = Start-Process -FilePath "npm.cmd" -ArgumentList "run","tauri","dev" -WorkingDirectory $root -RedirectStandardOutput $log -RedirectStandardError $errLog -WindowStyle Hidden -PassThru
Write-Output "tauri dev started pid=$($p.Id)"

$deadline = (Get-Date).AddSeconds(240)
$winFound = $false
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $proc = Get-Process -Name "personal-kb" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if ($proc) {
        Write-Output "window found: pid=$($proc.Id) handle=$($proc.MainWindowHandle) title=$($proc.MainWindowTitle)"
        Start-Sleep -Seconds 5
        $proc2 = Get-Process -Name "personal-kb" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
        if ($proc2) { $proc = $proc2; $winFound = $true; break }
    }
}

if (-not $winFound) {
    Write-Output "FAIL: window not found within 240s"
    Get-Content $log -Tail 30 -ErrorAction SilentlyContinue
    exit 1
}

$sig = '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);'
Add-Type -MemberDefinition $sig -Name Win32 -Namespace Native
[Native.Win32]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null
Start-Sleep -Seconds 2

$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$shot = Join-Path $evd "task-1-happy.png"
$bmp.Save($shot, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

$img = [System.Drawing.Bitmap]::FromFile($shot)
$colors = @{}
$step = 7
for ($x = 0; $x -lt $img.Width; $x += $step) {
    for ($y = 0; $y -lt $img.Height; $y += $step) {
        $c = $img.GetPixel($x, $y)
        $key = "$($c.R),$($c.G),$($c.B)"
        $colors[$key] = $true
    }
}
$img.Dispose()
$sizeKB = [math]::Round((Get-Item $shot).Length / 1KB)
Write-Output "screenshot: $shot ($sizeKB KB, unique colors sampled=$($colors.Count))"
if ($colors.Count -gt 100) { Write-Output "VERIFY: non-blank OK" } else { Write-Output "VERIFY: suspicious (few colors)"; exit 2 }
