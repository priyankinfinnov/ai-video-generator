import fs from "fs";
import path from "path";
import { exec } from "child_process";
import { promisify } from "util";
import { PrismaClient } from "@prisma/client";
import { config } from "../../../src/config/env";
import { GpuCoordinator } from "../../../src/cron/gpuCoordinator";
import { videoGenClient } from "../../../src/services/ai/videogen.client";
import ffmpegStatic from "ffmpeg-static";

const execAsync = promisify(exec);
const prisma = new PrismaClient();

interface ConfigDefinition {
  id: number;
  name: string;
  folderName: string;
  description: string;
  modifyWorkflow: (workflow: Record<string, any>) => void;
}

interface PartResult {
  partId: number;
  sequenceNumber: number;
  genSec: number;
  videoPath: string;
}

interface ConfigResult {
  config: ConfigDefinition;
  partResults: PartResult[];
  stitchingSec: number;
  totalGenSec: number;
  totalConfigSec: number;
  stitchedVideoPath: string;
  stitchedVideoOnlyPath: string;
  stitchedAudioPath: string;
  workflowPath: string;
}

function formatPromptText(rawPrompt: string | null): string {
  if (!rawPrompt) return "";
  try {
    const parsed = JSON.parse(rawPrompt);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      const miniMaxOrder = [
        "subject_definitions",
        "summary",
        "retention_analysis",
        "detailed_description",
        "overall_soundscape",
        "non_diegetic_music",
      ];
      const miniMaxSet = new Set(miniMaxOrder);
      const keysToRemove = new Set([
        "chapter",
        "target_duration",
        "script_lines_covered",
        "handoff",
        "tts_script_lines",
      ]);

      const remainingKeys = Object.keys(parsed).filter((k) => !keysToRemove.has(k));
      if (remainingKeys.length === 1 && remainingKeys[0] === "prompt" && typeof parsed.prompt === "string") {
        return parsed.prompt;
      }

      const hasMiniMaxKeys = remainingKeys.some((k) => miniMaxSet.has(k));
      if (hasMiniMaxKeys) {
        remainingKeys.sort((a, b) => {
          const idxA = miniMaxOrder.indexOf(a);
          const idxB = miniMaxOrder.indexOf(b);
          const posA = idxA !== -1 ? idxA : 999;
          const posB = idxB !== -1 ? idxB : 999;
          return posA - posB;
        });
      }

      const sections: string[] = [];
      for (const key of remainingKeys) {
        const value = (parsed as Record<string, unknown>)[key];
        if (value === undefined || value === null) continue;
        const title =
          hasMiniMaxKeys && (miniMaxSet.has(key) || key === "negative_prompt")
            ? `${key}:`
            : `${key.replace(/_/g, " ").toUpperCase()}:`;

        let contentStr = "";
        if (typeof value === "string") {
          contentStr = value;
        } else if (Array.isArray(value)) {
          contentStr = value
            .map((item) => {
              if (typeof item === "string") return item;
              if (typeof item === "object" && item !== null) {
                if (item.visual_description) {
                  const timeStr = item.timestamp ? `[${item.timestamp}] ` : "";
                  const tagStr = item.tag ? `${item.tag} ` : "";
                  const catStr = item.category ? `(${item.category})` : "";
                  const header = `${timeStr}${tagStr}${catStr}`.trim();
                  const desc = item.visual_description;
                  const sfx = item.sfx ? `. SFX: ${item.sfx}` : "";
                  const amb = item.ambient ? `. Ambient: ${item.ambient}` : "";
                  const mus = item.music ? `. Music: ${item.music}` : "";
                  return `${header ? header + ": " : ""}${desc}${sfx}${amb}${mus}`;
                }
                return JSON.stringify(item);
              }
              return String(item);
            })
            .join("\n");
        } else if (typeof value === "object") {
          contentStr = JSON.stringify(value, null, 2);
        } else {
          contentStr = String(value);
        }

        if (contentStr.trim()) {
          sections.push(`${title}\n${contentStr}`);
        }
      }
      if (sections.length > 0) return sections.join("\n\n");
    }
  } catch {
    // Fallback to raw string
  }
  return rawPrompt;
}

function resolveFfmpegCommand(): string {
  let ffmpegCmd = config.FFMPEG_PATH || "ffmpeg";
  if (ffmpegStatic && (ffmpegCmd === "ffmpeg" || !fs.existsSync(ffmpegCmd))) {
    ffmpegCmd = ffmpegStatic;
  }
  return ffmpegCmd;
}

async function getRecentDockerLogs(lines: number = 8): Promise<string> {
  try {
    const { stdout } = await execAsync(`docker logs --tail ${lines} comfyui_minimax_h3_api`);
    return stdout.trim();
  } catch {
    return "";
  }
}

async function stitchConfigVideos(
  parts: Array<{ sequenceNumber: number; audioPath: string | null }>,
  partVideoPaths: string[],
  outputDir: string
): Promise<{ stitchingSec: number; stitchedVideoPath: string; stitchedVideoOnlyPath: string; stitchedAudioPath: string }> {
  const ffmpegCmd = resolveFfmpegCommand();
  const startTime = Date.now();

  const stitchedVideoPath = path.join(outputDir, `stitched_video.mp4`);
  const stitchedVideoOnlyPath = path.join(outputDir, `stitched_video_only.mp4`);
  const stitchedAudioPath = path.join(outputDir, `stitched_audio.mp3`);

  const tempSegmentFiles: string[] = [];

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const visualPath = partVideoPaths[i];
    const audioPath = part.audioPath ? path.resolve(process.cwd(), part.audioPath) : null;
    const tempSegmentPath = path.join(outputDir, `temp_segment_${part.sequenceNumber}.mp4`);
    tempSegmentFiles.push(tempSegmentPath);

    let cmd: string;
    if (visualPath && fs.existsSync(visualPath) && audioPath && fs.existsSync(audioPath)) {
      cmd = `"${ffmpegCmd}" -y -i "${visualPath}" -i "${audioPath}" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset ultrafast -c:a aac -pix_fmt yuv420p -shortest "${tempSegmentPath}"`;
    } else if (visualPath && fs.existsSync(visualPath)) {
      cmd = `"${ffmpegCmd}" -y -i "${visualPath}" -map 0:v:0 -c:v libx264 -preset ultrafast -pix_fmt yuv420p "${tempSegmentPath}"`;
    } else {
      throw new Error(`Part ${part.sequenceNumber} has no valid video visual file.`);
    }

    console.log(`[Benchmark Stitcher]: Combining segment ${part.sequenceNumber}/${parts.length}...`);
    await execAsync(cmd);
  }

  // Concatenate segments
  const concatListPath = path.join(outputDir, `concat_list_${Date.now()}.txt`);
  const concatContent = tempSegmentFiles
    .map((file) => `file '${path.resolve(file).replace(/\\/g, "/")}'`)
    .join("\n");
  fs.writeFileSync(concatListPath, concatContent, "utf-8");

  const concatCmd = `"${ffmpegCmd}" -y -f concat -safe 0 -i "${concatListPath}" -c copy "${stitchedVideoPath}"`;
  console.log(`[Benchmark Stitcher]: Concatenating segments to ${stitchedVideoPath}...`);
  await execAsync(concatCmd);

  // Video-only
  const videoOnlyCmd = `"${ffmpegCmd}" -y -i "${stitchedVideoPath}" -an -c:v copy "${stitchedVideoOnlyPath}"`;
  console.log(`[Benchmark Stitcher]: Stripping audio for video-only at ${stitchedVideoOnlyPath}...`);
  await execAsync(videoOnlyCmd);

  // Audio-only
  const audioParts = parts
    .map((p) => (p.audioPath ? path.resolve(process.cwd(), p.audioPath) : null))
    .filter((p): p is string => !!p && fs.existsSync(p));

  if (audioParts.length > 0) {
    const concatAudioListPath = path.join(outputDir, `concat_audio_list_${Date.now()}.txt`);
    const concatAudioContent = audioParts
      .map((file) => `file '${path.resolve(file).replace(/\\/g, "/")}'`)
      .join("\n");
    fs.writeFileSync(concatAudioListPath, concatAudioContent, "utf-8");

    const audioConcatCmd = `"${ffmpegCmd}" -y -f concat -safe 0 -i "${concatAudioListPath}" -c copy "${stitchedAudioPath}"`;
    console.log(`[Benchmark Stitcher]: Concatenating audio parts into ${stitchedAudioPath}...`);
    await execAsync(audioConcatCmd);

    if (fs.existsSync(concatAudioListPath)) fs.unlinkSync(concatAudioListPath);
  }

  // Cleanup temp files
  if (fs.existsSync(concatListPath)) fs.unlinkSync(concatListPath);
  for (const f of tempSegmentFiles) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }

  const stitchingSec = (Date.now() - startTime) / 1000;
  return { stitchingSec, stitchedVideoPath, stitchedVideoOnlyPath, stitchedAudioPath };
}

async function main() {
  console.log("=================================================================");
  console.log(" 🚀 STARTING MINIMAX H3 SLA BENCHMARK SUITE FOR PROJECT 86       ");
  console.log("=================================================================");

  const baseWorkflowPath = path.resolve(
    process.cwd(),
    "comfyui-minimax-h3",
    "workflows",
    "h3-singularity-SLA-API.json"
  );

  if (!fs.existsSync(baseWorkflowPath)) {
    throw new Error(`Base SLA workflow template not found at: ${baseWorkflowPath}`);
  }

  const benchmarkRootDir = path.resolve(process.cwd(), "storage", "benchmarks", "minimax_h3_sla_benchmark");
  const workflowsDir = path.join(benchmarkRootDir, "workflows");
  fs.mkdirSync(workflowsDir, { recursive: true });

  const configs: ConfigDefinition[] = [
    {
      id: 1,
      name: "base_sla",
      folderName: "config_1_base_sla",
      description: "Base workflow (h3-singularity-SLA-API.json) as is: UNET -> TurboLoRA -> ComfyKitchen/SageAttention -> H3SLAAttention -> MiniMaxH3SigmaShift -> BasicGuider (Baseline).",
      modifyWorkflow: (_wf) => {
        // Unmodified baseline
      },
    },
    {
      id: 2,
      name: "add_easy_cache",
      folderName: "config_2_add_easy_cache",
      description: "Base workflow + EasyCache: Inserted EasyCache (Node 160) between MiniMaxH3SigmaShift (Node 154) and BasicGuider (Node 126).",
      modifyWorkflow: (wf) => {
        wf["160"] = {
          inputs: {
            reuse_threshold: 0.2,
            start_percent: 0.15,
            end_percent: 0.95,
            verbose: false,
            model: ["154", 0],
          },
          class_type: "EasyCache",
          _meta: {
            title: "EasyCache",
          },
        };
        if (wf["126"]?.inputs) {
          wf["126"].inputs.model = ["160", 0];
        }
      },
    },
    {
      id: 3,
      name: "add_sol_attn",
      folderName: "config_3_add_sol_attn",
      description: "Base workflow + Patch Sol-Attn: Inserted SolAttnPatch (Node 161) between MiniMaxH3SigmaShift (Node 154) and BasicGuider (Node 126).",
      modifyWorkflow: (wf) => {
        wf["161"] = {
          inputs: {
            tau: 1.3,
            start_percent: 0.2,
            end_percent: 1,
            min_tokens: 4096,
            int8_qk: true,
            sink_conditioning: "exact_kv",
            morton: true,
            morton_curve: "3d",
            int8_pv: true,
            verbose: false,
            use_tma: false,
            dense_blocks: "",
            model: ["154", 0],
          },
          class_type: "SolAttnPatch",
          _meta: {
            title: "Patch Sol-Attn",
          },
        };
        if (wf["126"]?.inputs) {
          wf["126"].inputs.model = ["161", 0];
        }
      },
    },
    {
      id: 4,
      name: "add_easy_cache_and_sol_attn",
      folderName: "config_4_add_easy_cache_and_sol_attn",
      description: "Base workflow + both Patch Sol-Attn & EasyCache: MiniMaxH3SigmaShift (Node 154) -> SolAttnPatch (Node 161) -> EasyCache (Node 160) -> BasicGuider (Node 126).",
      modifyWorkflow: (wf) => {
        wf["161"] = {
          inputs: {
            tau: 1.3,
            start_percent: 0.2,
            end_percent: 1,
            min_tokens: 4096,
            int8_qk: true,
            sink_conditioning: "exact_kv",
            morton: true,
            morton_curve: "3d",
            int8_pv: true,
            verbose: false,
            use_tma: false,
            dense_blocks: "",
            model: ["154", 0],
          },
          class_type: "SolAttnPatch",
          _meta: {
            title: "Patch Sol-Attn",
          },
        };
        wf["160"] = {
          inputs: {
            reuse_threshold: 0.2,
            start_percent: 0.15,
            end_percent: 0.95,
            verbose: false,
            model: ["161", 0],
          },
          class_type: "EasyCache",
          _meta: {
            title: "EasyCache",
          },
        };
        if (wf["126"]?.inputs) {
          wf["126"].inputs.model = ["160", 0];
        }
      },
    },
  ];

  // 1. Prepare custom workflow JSON files
  console.log("\n[Benchmark]: Preparing workflow JSON configurations...");
  const rawBaseWf = fs.readFileSync(baseWorkflowPath, "utf-8");

  for (const cfg of configs) {
    const wfObj = JSON.parse(rawBaseWf);
    cfg.modifyWorkflow(wfObj);
    const cfgWfPath = path.join(workflowsDir, `${cfg.folderName}.json`);
    fs.writeFileSync(cfgWfPath, JSON.stringify(wfObj, null, 2), "utf-8");
    console.log(`  - Config ${cfg.id} (${cfg.name}): saved to ${cfgWfPath}`);
  }

  // 2. Fetch Project 86 details
  const project = await prisma.videoProject.findUnique({
    where: { id: 86 },
    include: {
      persona: true,
      parts: {
        include: { assets: true },
        orderBy: { sequenceNumber: "asc" },
      },
    },
  });

  if (!project) {
    throw new Error("Project 86 not found in database.");
  }

  console.log(`\n[Benchmark]: Project 86 loaded (${project.parts.length} parts).`);
  console.log(`Persona: ${project.persona.name} | Reference Image: ${project.persona.characterSheetPath}`);

  const refImage = project.persona.characterSheetPath;

  // 3. Ensure GPU phase VIDEOGEN (starts comfyui_minimax_h3_api container, unloads LLMs)
  console.log("\n[Benchmark]: Coordinating GPU environment for VIDEOGEN phase...");
  const gpuCoordinator = new GpuCoordinator();
  await gpuCoordinator.ensurePhaseEnvironment("VIDEOGEN");
  console.log("✅ GPU environment ready for MiniMax H3 video generation.");

  // 4. Run Benchmark across all configurations
  const allConfigResults: ConfigResult[] = [];

  for (const cfg of configs) {
    console.log(`\n=================================================================`);
    console.log(` 🎬 RUNNING CONFIGURATION ${cfg.id}/4: ${cfg.folderName.toUpperCase()} `);
    console.log(` Description: ${cfg.description}`);
    console.log(`=================================================================`);

    const configOutputDir = path.join(benchmarkRootDir, cfg.folderName);
    fs.mkdirSync(configOutputDir, { recursive: true });

    const cfgWfPath = path.join(workflowsDir, `${cfg.folderName}.json`);
    const partResults: PartResult[] = [];
    const partVideoPaths: string[] = [];
    const configStartTime = Date.now();

    for (const part of project.parts) {
      const asset = part.assets[0];
      const promptText = formatPromptText(asset?.prompt || part.partText);
      const audioPath = part.audioPath ? path.resolve(process.cwd(), part.audioPath) : null;
      const targetDuration = asset?.desiredDuration || part.audioDuration || 6;
      const partVideoOutput = path.join(configOutputDir, `part_${part.sequenceNumber}.mp4`);

      console.log(`\n▶️ Generating Part ${part.id} (Seq ${part.sequenceNumber}/${project.parts.length}) | Target Duration: ${targetDuration}s`);
      console.log(`  Audio Path: ${audioPath}`);
      console.log(`  Output Path: ${partVideoOutput}`);

      // Start periodic docker log heartbeat in background during generation
      let isGenerating = true;
      const heartbeatTimer = setInterval(async () => {
        if (!isGenerating) return;
        const recentLogs = await getRecentDockerLogs(3);
        const elapsed = ((Date.now() - partStartTime) / 1000).toFixed(0);
        console.log(`  ⏳ [Elapsed: ${elapsed}s] ComfyUI container status:\n     ${recentLogs.replace(/\n/g, "\n     ")}`);
      }, 45000);

      const partStartTime = Date.now();
      try {
        await videoGenClient.generateVideo(
          promptText,
          refImage,
          partVideoOutput,
          cfgWfPath,
          targetDuration,
          audioPath
        );
      } catch (genErr) {
        console.error(`\n❌ Error during generation of Part ${part.sequenceNumber} in Config ${cfg.id}:`, genErr);
        const dumpLogs = await getRecentDockerLogs(20);
        console.error(`Recent Docker Logs:\n${dumpLogs}`);
        throw genErr;
      } finally {
        isGenerating = false;
        clearInterval(heartbeatTimer);
      }

      const partGenSec = (Date.now() - partStartTime) / 1000;
      console.log(`  ✅ Part ${part.sequenceNumber} generated in ${partGenSec.toFixed(2)}s (${(partGenSec / 60).toFixed(2)} min)`);

      partResults.push({
        partId: part.id,
        sequenceNumber: part.sequenceNumber,
        genSec: partGenSec,
        videoPath: partVideoOutput,
      });
      partVideoPaths.push(partVideoOutput);
    }

    const totalGenSec = partResults.reduce((acc, r) => acc + r.genSec, 0);

    // Stitch videos for this config
    console.log(`\n🧵 Stitching all ${project.parts.length} video parts for Config ${cfg.id} (${cfg.name})...`);
    const stitchRes = await stitchConfigVideos(project.parts, partVideoPaths, configOutputDir);
    const totalConfigSec = (Date.now() - configStartTime) / 1000;

    console.log(`✅ Config ${cfg.id} completed! Total Generation: ${totalGenSec.toFixed(2)}s | Stitching: ${stitchRes.stitchingSec.toFixed(2)}s | Total: ${totalConfigSec.toFixed(2)}s (${(totalConfigSec / 60).toFixed(2)} min)`);

    allConfigResults.push({
      config: cfg,
      partResults,
      stitchingSec: stitchRes.stitchingSec,
      totalGenSec,
      totalConfigSec,
      stitchedVideoPath: stitchRes.stitchedVideoPath,
      stitchedVideoOnlyPath: stitchRes.stitchedVideoOnlyPath,
      stitchedAudioPath: stitchRes.stitchedAudioPath,
      workflowPath: cfgWfPath,
    });
  }

  // 5. Generate Markdown Report
  console.log("\n=================================================================");
  console.log(" 📊 GENERATING BENCHMARK REPORT ");
  console.log("=================================================================");

  const baselineResult = allConfigResults.find((r) => r.config.id === 1);
  const baselineTotalTime = baselineResult ? baselineResult.totalGenSec : 1;

  let reportContent = `# ComfyUI MiniMax H3 SLA Performance & Quality Benchmark Report

**Project ID**: 86  
**Persona ID**: 1 (${project.persona.name})  
**Reference Image**: \`${project.persona.characterSheetPath}\`  
**Base Workflow**: \`comfyui-minimax-h3/workflows/h3-singularity-SLA-API.json\`  
**Date**: ${new Date().toISOString()}  
**Total Configurations Tested**: 4  
**Total Video Clips Generated**: ${allConfigResults.length * project.parts.length} clips  

---

## Executive Summary & Speed Comparison

| Config ID | Configuration Name | Total Video Gen Time | Avg Time / Clip | Speed vs Baseline | Stitching Time | Total Elapsed |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
`;

  for (const r of allConfigResults) {
    const avgClipTime = r.totalGenSec / r.partResults.length;
    const diffPct = ((r.totalGenSec - baselineTotalTime) / baselineTotalTime) * 100;
    const speedStr =
      r.config.id === 1
        ? "**Baseline (100%)**"
        : `${diffPct < 0 ? "⚡ " : "🐢 "}${diffPct < 0 ? "" : "+"}${diffPct.toFixed(1)}% (${(baselineTotalTime / r.totalGenSec).toFixed(2)}x)`;

    reportContent += `| **${r.config.id}** | \`${r.config.folderName}\` | **${r.totalGenSec.toFixed(1)}s** (${(r.totalGenSec / 60).toFixed(2)} min) | ${avgClipTime.toFixed(1)}s | ${speedStr} | ${r.stitchingSec.toFixed(1)}s | ${r.totalConfigSec.toFixed(1)}s (${(r.totalConfigSec / 60).toFixed(2)} min) |\n`;
  }

  reportContent += `
---

## Detailed Configuration Breakdown

`;

  for (const r of allConfigResults) {
    reportContent += `### Configuration ${r.config.id}: \`${r.config.folderName}\`

* **Description**: ${r.config.description}
* **Workflow Template**: [\`${path.basename(r.workflowPath)}\`](file:///${r.workflowPath.replace(/\\/g, "/")})
* **Output Folder**: [\`${r.config.folderName}\`](file:///${path.dirname(r.stitchedVideoPath).replace(/\\/g, "/")})
* **Stitched Video Output**: [\`stitched_video.mp4\`](file:///${r.stitchedVideoPath.replace(/\\/g, "/")})
* **Stitched Video Only**: [\`stitched_video_only.mp4\`](file:///${r.stitchedVideoOnlyPath.replace(/\\/g, "/")})
* **Stitched Audio**: [\`stitched_audio.mp3\`](file:///${r.stitchedAudioPath.replace(/\\/g, "/")})

#### Per-Part Generation Times

| Part # | Sequence | Part DB ID | Audio Duration | Generation Time (s) | Generation Time (min) | Video File |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
`;

    for (const pr of r.partResults) {
      const partObj = project.parts.find((p) => p.id === pr.partId);
      const audioDur = partObj?.audioDuration || 0;
      reportContent += `| Part ${pr.sequenceNumber} | Seq ${pr.sequenceNumber} | ${pr.partId} | ${audioDur}s | ${pr.genSec.toFixed(2)}s | ${(pr.genSec / 60).toFixed(2)} min | [\`part_${pr.sequenceNumber}.mp4\`](file:///${pr.videoPath.replace(/\\/g, "/")}) |\n`;
    }

    reportContent += `\n`;
  }

  reportContent += `---

## Verification & Manual Review Instructions

1. **Stitched Videos for Direct Quality Inspection**:
   * Config 1 (Base SLA): [stitched_video.mp4](file:///${allConfigResults[0]?.stitchedVideoPath.replace(/\\/g, "/")})
   * Config 2 (+ EasyCache): [stitched_video.mp4](file:///${allConfigResults[1]?.stitchedVideoPath.replace(/\\/g, "/")})
   * Config 3 (+ Sol-Attn): [stitched_video.mp4](file:///${allConfigResults[2]?.stitchedVideoPath.replace(/\\/g, "/")})
   * Config 4 (+ Both): [stitched_video.mp4](file:///${allConfigResults[3]?.stitchedVideoPath.replace(/\\/g, "/")})

2. **Observations & Findings**:
   * Compare temporal consistency, prompt adherence, visual artifacts, motion fluidity, and audio sync across all 4 stitched outputs.
`;

  const reportPath = path.join(benchmarkRootDir, "BENCHMARK_REPORT.md");
  fs.writeFileSync(reportPath, reportContent, "utf-8");

  console.log(`\n🎉 BENCHMARK COMPLETE! Report written to:\n  ${reportPath}`);
}

main()
  .catch((err) => {
    console.error("❌ Benchmark failed with error:", err);
    process.exit(1);
  })
  .finally(() => {
    prisma.$disconnect();
  });
