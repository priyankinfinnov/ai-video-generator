# 🚀 System Performance Monitoring & Telemetry

This folder contains a complete, reusable performance logging and analysis suite for video generation pipeline runs. It tracks hardware metrics (GPU VRAM, GPU Core utilization, System RAM, CPU, GPU Temperature) alongside active Docker container phases.

---

## 📁 Key Files

1. **[scripts/performance/monitor_performance.ps1](file:///e:/Video%20creation/scripts/performance/monitor_performance.ps1)**
   - PowerShell script that records system and GPU telemetry every 5 seconds (configurable).
   - Writes timestamps, CPU %, RAM MB/%, GPU VRAM MB/%, GPU Temp, and active Docker containers into CSV files stored under `storage/logs/`.
   - Always updates `storage/logs/performance_latest.csv` for easy analysis.

2. **[scripts/performance/analyze_performance.ts](file:///e:/Video%20creation/scripts/performance/analyze_performance.ts)**
   - TypeScript analysis script that parses telemetry logs and generates a formatted report.
   - Computes averages, peak loads, phase distributions, thermal risks, VRAM spikes, and idle GPU gaps.

---

### 1. Clean Up Old Logs (Optional)
To clear previous test log files from `storage/logs/`:
```powershell
npm run clean:logs
```

### 2. Start Application with Live Logging (Optional but Recommended)
To stream console logs while saving them to `storage/logs/app_latest.log`:
```powershell
npm run dev:log
```

### 3. Start Hardware Performance Monitoring
To monitor for 1 hour (3600 seconds):
```powershell
npm run monitor:perf
```

To run with custom duration (e.g. 30 minutes / 1800 seconds) or custom sampling interval:
```powershell
powershell -ExecutionPolicy Bypass -File ./scripts/performance/monitor_performance.ps1 -DurationSeconds 1800 -IntervalSeconds 5
```

To run continuously until stopped (`Ctrl+C`):
```powershell
powershell -ExecutionPolicy Bypass -File ./scripts/performance/monitor_performance.ps1 -DurationSeconds 0
```

### 3. Analyze Results with Log Correlation
To analyze the latest recorded run (`storage/logs/performance_latest.csv` and `storage/logs/app_latest.log`):
```powershell
npm run analyze:perf
```

To analyze a specific historical log file:
```powershell
npx tsx scripts/performance/analyze_performance.ts storage/logs/performance_20260808_214409.csv storage/logs/app_latest.log
```
