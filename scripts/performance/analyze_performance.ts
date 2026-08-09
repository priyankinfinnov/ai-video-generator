import fs from "fs";
import path from "path";

interface TelemetryRow {
  timestamp: string;
  timeMs: number;
  cpuUsagePct: number;
  ramUsedMb: number;
  ramTotalMb: number;
  ramUsedPct: number;
  gpuName: string;
  gpuUtilPct: number;
  gpuVramUsedMb: number;
  gpuVramTotalMb: number;
  gpuVramPct: number;
  gpuTempC: number;
  activeContainers: string;
}

interface AppLogEvent {
  timestamp?: string;
  timeMs?: number;
  line: string;
  tag: string;
}

function parseCsv(filePath: string): TelemetryRow[] {
  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length <= 1) return [];

  const rows: TelemetryRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const parts = line.split(/,(?=(?:[^']*'[^']*')*[^']*$)/);
    if (parts.length < 12) continue;

    const cleanStr = (val: string) => val.trim().replace(/^['"]|['"]$/g, "");
    const timeStr = cleanStr(parts[0]);

    rows.push({
      timestamp: timeStr,
      timeMs: new Date(timeStr).getTime(),
      cpuUsagePct: parseFloat(parts[1]) || 0,
      ramUsedMb: parseFloat(parts[2]) || 0,
      ramTotalMb: parseFloat(parts[3]) || 0,
      ramUsedPct: parseFloat(parts[4]) || 0,
      gpuName: cleanStr(parts[5]),
      gpuUtilPct: parseFloat(parts[6]) || 0,
      gpuVramUsedMb: parseFloat(parts[7]) || 0,
      gpuVramTotalMb: parseFloat(parts[8]) || 0,
      gpuVramPct: parseFloat(parts[9]) || 0,
      gpuTempC: parseFloat(parts[10]) || 0,
      activeContainers: cleanStr(parts[11]),
    });
  }

  return rows;
}

function parseAppLogs(appLogPath: string): AppLogEvent[] {
  if (!fs.existsSync(appLogPath)) return [];
  const content = fs.readFileSync(appLogPath, "utf-8");
  const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0);

  const events: AppLogEvent[] = [];
  const isoTimeRegex = /\b\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?\b/;

  for (const line of lines) {
    const match = line.match(isoTimeRegex);
    let tag = "GENERAL";

    if (line.includes("[WorkerDaemon]")) tag = "WORKER";
    else if (line.includes("[GpuCoordinator]")) tag = "GPU_COORD";
    else if (line.includes("[pipeline.service]")) tag = "PIPELINE";
    else if (line.includes("[tts.client]") || line.includes("[videogen.client]")) tag = "AI_CLIENT";
    else if (line.includes("[ffmpegStitcher]")) tag = "FFMPEG";

    const timestamp = match ? match[0] : undefined;
    const timeMs = timestamp ? new Date(timestamp).getTime() : undefined;

    events.push({
      timestamp,
      timeMs,
      line: line.trim(),
      tag,
    });
  }

  return events;
}

function analyzeTelemetry(csvPath: string, appLogPath?: string) {
  const fullCsvPath = path.resolve(csvPath);
  if (!fs.existsSync(fullCsvPath)) {
    console.error(`❌ Performance log file not found at: ${fullCsvPath}`);
    process.exit(1);
  }

  console.log(`\n==========================================================`);
  console.log(` 📊 Analyzing System Performance & Application Logs`);
  console.log(` Telemetry File : ${path.basename(fullCsvPath)}`);

  const resolvedAppLogPath = appLogPath
    ? path.resolve(appLogPath)
    : path.join(path.dirname(fullCsvPath), "app_latest.log");

  const appLogsExist = fs.existsSync(resolvedAppLogPath);
  if (appLogsExist) {
    console.log(` App Log File   : ${path.basename(resolvedAppLogPath)}`);
  } else {
    console.log(` App Log File   : (Not found - run 'npm run dev:log' to capture application logs)`);
  }
  console.log(`==========================================================`);

  const rows = parseCsv(fullCsvPath);
  if (rows.length === 0) {
    console.log(`⚠️ Log file is empty or has no sample rows.`);
    return;
  }

  const firstTime = rows[0].timeMs;
  const lastTime = rows[rows.length - 1].timeMs;
  const durationSec = Math.round((lastTime - firstTime) / 1000);
  const durationMins = (durationSec / 60).toFixed(1);

  // Aggregations
  const cpuVals = rows.map(r => r.cpuUsagePct);
  const ramVals = rows.map(r => r.ramUsedMb);
  const ramPctVals = rows.map(r => r.ramUsedPct);
  const vramVals = rows.map(r => r.gpuVramUsedMb);
  const vramPctVals = rows.map(r => r.gpuVramPct);
  const gpuUtilVals = rows.map(r => r.gpuUtilPct);
  const tempVals = rows.map(r => r.gpuTempC);

  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / (arr.length || 1);
  const max = (arr: number[]) => (arr.length ? Math.max(...arr) : 0);
  const min = (arr: number[]) => (arr.length ? Math.min(...arr) : 0);

  const gpuName = rows[0].gpuName || "Unknown GPU";
  const ramTotal = rows[0].ramTotalMb || 0;
  const vramTotal = rows[0].gpuVramTotalMb || 0;

  console.log(`\n📈 Hardware Summary (${rows.length} samples over ${durationSec}s / ${durationMins} mins):`);
  console.log(`  • Hardware Detected   : ${gpuName} | ${ramTotal} MB System RAM`);
  console.log(`  • CPU Usage           : Avg ${avg(cpuVals).toFixed(1)}% | Peak ${max(cpuVals).toFixed(1)}% | Min ${min(cpuVals).toFixed(1)}%`);
  console.log(`  • System RAM Used     : Avg ${avg(ramVals).toFixed(0)} MB (${avg(ramPctVals).toFixed(1)}%) | Peak ${max(ramVals).toFixed(0)} MB (${max(ramPctVals).toFixed(1)}%)`);
  console.log(`  • GPU VRAM Used       : Avg ${avg(vramVals).toFixed(0)} MB (${avg(vramPctVals).toFixed(1)}%) | Peak ${max(vramVals).toFixed(0)} MB / ${vramTotal} MB (${max(vramPctVals).toFixed(1)}%)`);
  console.log(`  • GPU Core Util       : Avg ${avg(gpuUtilVals).toFixed(1)}% | Peak ${max(gpuUtilVals).toFixed(1)}%`);
  console.log(`  • GPU Max Temp        : Peak ${max(tempVals)}°C`);

  // Container State Breakdown
  const containerCounts: Record<string, number> = {};
  rows.forEach(r => {
    containerCounts[r.activeContainers] = (containerCounts[r.activeContainers] || 0) + 1;
  });

  console.log(`\n🐳 Container Phase Distribution:`);
  Object.entries(containerCounts).forEach(([containers, count]) => {
    const pct = ((count / rows.length) * 100).toFixed(1);
    const secs = Math.round(count * (durationSec / (rows.length || 1)));
    console.log(`  • Active Containers [ ${containers} ]: ${secs}s (${pct}%)`);
  });

  // Correlate with App Logs if available
  if (appLogsExist) {
    const appEvents = parseAppLogs(resolvedAppLogPath);
    console.log(`\n🔗 App Log & Hardware Correlation (${appEvents.length} application log lines):`);

    const phaseKeywords = ["LLM PHASE", "TTS PHASE", "IMAGEGEN PHASE", "VIDEOGEN PHASE", "Stitching", "COMPLETED", "FAILED"];
    const keyPhaseLogs = appEvents.filter(e => phaseKeywords.some(kw => e.line.includes(kw)));

    if (keyPhaseLogs.length > 0) {
      console.log(`  Key Pipeline Events Detected:`);
      keyPhaseLogs.forEach(ev => {
        const hasTimePrefix = /^\[?\d{4}-\d{2}-\d{2}/.test(ev.line);
        const timeTag = (ev.timestamp && !hasTimePrefix) ? `[${ev.timestamp}] ` : "";
        console.log(`    ↳ ${timeTag}${ev.line}`);
      });
    } else {
      console.log(`  Captured ${appEvents.length} log lines. Showing last 5 events:`);
      appEvents.slice(-5).forEach(ev => console.log(`    ↳ ${ev.line}`));
    }
  }

  // Bottleneck & Optimization Analysis
  console.log(`\n💡 Optimization Insights & Recommendations:`);
  const warnings: string[] = [];

  if (max(vramPctVals) > 90) {
    warnings.push(`⚠️ HIGH VRAM USAGE: Peak VRAM reached ${max(vramPctVals).toFixed(1)}% (${max(vramVals).toFixed(0)} MB). Recommend batch size or image/video resolution tuning.`);
  }
  if (max(tempVals) > 82) {
    warnings.push(`⚠️ THERMAL THROTTLING RISK: GPU Peak Temperature reached ${max(tempVals)}°C. Check system cooling/fan curve.`);
  }
  if (avg(gpuUtilVals) < 25 && durationSec > 60) {
    warnings.push(`⚠️ GPU IDLE OVERHEAD: Average GPU utilization was only ${avg(gpuUtilVals).toFixed(1)}%. Model unloading/reloading polling or CPU processing created idle hardware gaps.`);
  }
  if (max(ramPctVals) > 85) {
    warnings.push(`⚠️ HIGH SYSTEM RAM USAGE: Peak RAM reached ${max(ramPctVals).toFixed(1)}% (${max(ramVals).toFixed(0)} MB). Monitor for potential memory leaks in Node/Prisma process.`);
  }

  if (warnings.length === 0) {
    console.log(`  ✅ System hardware operated within optimal efficiency and safety bounds.`);
  } else {
    warnings.forEach(w => console.log(`  ${w}`));
  }
  console.log(`==========================================================\n`);
}

const csvTarget = process.argv[2] || path.join("storage", "logs", "performance_latest.csv");
const appLogTarget = process.argv[3];
analyzeTelemetry(csvTarget, appLogTarget);
