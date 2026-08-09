param (
    [int]$DurationSeconds = 3600, # Default: 1 hour (3600s). Set to 0 to run indefinitely until Ctrl+C
    [int]$IntervalSeconds = 5,    # Sample every 5 seconds
    [string]$OutputFile = ""
)

# Ensure storage/logs directory exists
$logDir = Join-Path $PSScriptRoot "..\..\storage\logs"
if (-not (Test-Path $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
if ([string]::IsNullOrWhiteSpace($OutputFile)) {
    $OutputFile = Join-Path $logDir "performance_$timestamp.csv"
}

$latestFile = Join-Path $logDir "performance_latest.csv"

$durationText = "Indefinite (Press Ctrl+C to stop)"
if ($DurationSeconds -gt 0) {
    $mins = [math]::Round($DurationSeconds / 60, 1)
    $durationText = "$DurationSeconds seconds ($mins mins)"
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " System Performance Monitor (GPU, VRAM, CPU, RAM)" -ForegroundColor Green
Write-Host " Output File : $OutputFile" -ForegroundColor Yellow
Write-Host " Latest Link : $latestFile" -ForegroundColor Yellow
Write-Host " Duration    : $durationText" -ForegroundColor Yellow
Write-Host " Interval    : $IntervalSeconds seconds" -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan

# CSV Header
$csvHeader = "timestamp,cpu_usage_pct,ram_used_mb,ram_total_mb,ram_used_pct,gpu_name,gpu_util_pct,gpu_vram_used_mb,gpu_vram_total_mb,gpu_vram_pct,gpu_temp_c,active_containers"
Set-Content -Path $OutputFile -Value $csvHeader -Encoding UTF8
Set-Content -Path $latestFile -Value $csvHeader -Encoding UTF8

$startTime = Get-Date
$samplesCount = 0

try {
    while ($true) {
        $now = Get-Date
        $elapsed = ($now - $startTime).TotalSeconds

        if ($DurationSeconds -gt 0 -and $elapsed -ge $DurationSeconds) {
            Write-Host "`nMonitoring completed after $DurationSeconds seconds." -ForegroundColor Green
            break
        }

        # 1. Date & Time
        $timeStr = $now.ToString("yyyy-MM-dd HH:mm:ss")

        # 2. CPU & RAM
        $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
        $ramTotalMB = if ($os) { [math]::Round($os.TotalVisibleMemorySize / 1024, 1) } else { 0 }
        $ramFreeMB = if ($os) { [math]::Round($os.FreePhysicalMemory / 1024, 1) } else { 0 }
        $ramUsedMB = $ramTotalMB - $ramFreeMB
        $ramUsedPct = if ($ramTotalMB -gt 0) { [math]::Round(($ramUsedMB / $ramTotalMB) * 100, 1) } else { 0 }

        $cpuProc = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Measure-Object -Property LoadPercentage -Average
        $cpuPct = if ($cpuProc) { [math]::Round($cpuProc.Average, 1) } else { 0 }

        # 3. GPU Telemetry via nvidia-smi
        $gpuName = "N/A"
        $gpuUtilPct = 0
        $gpuVramUsedMB = 0
        $gpuVramTotalMB = 0
        $gpuVramPct = 0
        $gpuTempC = 0

        $nvidiaSmiOut = nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits 2>$null
        if ($nvidiaSmiOut) {
            $rawLine = if ($nvidiaSmiOut -is [array]) { $nvidiaSmiOut[0] } else { $nvidiaSmiOut.ToString() }
            $parts = $rawLine.Split(',')
            if ($parts.Count -ge 5) {
                $gpuName = $parts[0].Trim()
                $gpuUtilPct = [double]($parts[1].Trim())
                $gpuVramUsedMB = [double]($parts[2].Trim())
                $gpuVramTotalMB = [double]($parts[3].Trim())
                $gpuTempC = [double]($parts[4].Trim())
                if ($gpuVramTotalMB -gt 0) {
                    $gpuVramPct = [math]::Round(($gpuVramUsedMB / $gpuVramTotalMB) * 100, 1)
                }
            }
        }

        # 4. Running Docker containers
        $containersOut = docker ps --format "{{.Names}}" 2>$null
        $activeContainers = if ($containersOut) { ($containersOut -join "|") } else { "none" }

        # Format CSV Line
        $cleanGpuName = $gpuName.Replace('"', '').Replace("'", "")
        $cleanContainers = $activeContainers.Replace('"', '').Replace("'", "")
        $logLine = "$timeStr,$cpuPct,$ramUsedMB,$ramTotalMB,$ramUsedPct,'$cleanGpuName',$gpuUtilPct,$gpuVramUsedMB,$gpuVramTotalMB,$gpuVramPct,$gpuTempC,'$cleanContainers'"
        Add-Content -Path $OutputFile -Value $logLine -Encoding UTF8
        Copy-Item -Path $OutputFile -Destination $latestFile -Force

        $samplesCount++
        $elapsedFmt = [math]::Round($elapsed, 0)
        Write-Host "[$timeStr | ${elapsedFmt}s] CPU: ${cpuPct}% | RAM: ${ramUsedMB}MB (${ramUsedPct}%) | GPU: ${gpuUtilPct}% | VRAM: ${gpuVramUsedMB}/${gpuVramTotalMB}MB (${gpuVramPct}%) | Temp: ${gpuTempC}C | Containers: $cleanContainers"

        Start-Sleep -Seconds $IntervalSeconds
    }
} finally {
    Write-Host "`nSaved $samplesCount performance samples to:" -ForegroundColor Cyan
    Write-Host "   $OutputFile" -ForegroundColor Yellow
}
