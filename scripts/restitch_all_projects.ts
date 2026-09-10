import { prisma } from "../src/config/db";
import { config } from "../src/config/env";
import { stitchProjectVideo, stitchProjectAudio } from "../src/utils/ffmpegStitcher";
import { VideoProjectStatus } from "@prisma/client";
import path from "path";
import fs from "fs";

async function main() {
  console.log("[Restitch]: Starting storage cleanup and re-stitching for all database projects...");

  const projects = await prisma.videoProject.findMany({
    orderBy: { id: "asc" },
    include: {
      _count: {
        select: { parts: true }
      }
    }
  });

  console.log(`[Restitch]: Found ${projects.length} projects in database.`);

  const summary = {
    total: projects.length,
    cleaned: 0,
    stitchedVideo: 0,
    stitchedAudio: 0,
    skippedOrFailed: 0,
    errors: [] as { projectId: number; error: string }[]
  };

  for (const project of projects) {
    const projectAssetDir =
      project.exportDirectory && fs.existsSync(project.exportDirectory)
        ? project.exportDirectory
        : path.resolve(path.join(config.ASSET_STORE_DIR, `project_${project.id}`));

    console.log(`\n------------------------------------------------------------`);
    console.log(`[Restitch]: Project ${project.id} (${project.type}) in ${projectAssetDir}`);

    // 1. Remove all stitched video files from storage
    if (fs.existsSync(projectAssetDir)) {
      const files = fs.readdirSync(projectAssetDir);
      let removedCount = 0;
      for (const file of files) {
        if (file.startsWith("stitched_video") && file.endsWith(".mp4")) {
          const filePath = path.join(projectAssetDir, file);
          try {
            fs.unlinkSync(filePath);
            console.log(`  🗑️ Deleted old stitched file: ${file}`);
            removedCount++;
          } catch (delErr) {
            console.warn(`  ⚠️ Failed to delete ${file}:`, delErr);
          }
        }
      }
      summary.cleaned += removedCount;
    } else {
      console.log(`  ℹ️ Asset directory does not exist yet: ${projectAssetDir}`);
    }

    // 2. Re-run stitching
    if (project._count.parts === 0) {
      console.log(`  ⏭️ Skipping: Project ${project.id} has 0 parts.`);
      summary.skippedOrFailed++;
      continue;
    }

    try {
      if (project.type === "AUDIOBOOK") {
        console.log(`  🎙️ Stitching audiobook audio parts...`);
        const audioResult = await stitchProjectAudio(project.id, projectAssetDir);
        console.log(`  ✅ Stitched audio created at: ${audioResult}`);

        await prisma.videoProject.update({
          where: { id: project.id },
          data: {
            status: VideoProjectStatus.COMPLETED,
            exportDirectory: projectAssetDir
          }
        });
        summary.stitchedAudio++;
      } else {
        console.log(`  🎬 Stitching video segments into stitched_video_480p.mp4...`);
        const videoResult = await stitchProjectVideo(project.id, projectAssetDir);
        console.log(`  ✅ Stitched video created at: ${videoResult}`);

        // Update project status to UPSCALING_PENDING
        await prisma.videoProject.update({
          where: { id: project.id },
          data: {
            status: VideoProjectStatus.UPSCALING_PENDING,
            exportDirectory: projectAssetDir
          }
        });
        summary.stitchedVideo++;
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`  ❌ Failed to stitch Project ${project.id}:`, errMsg);
      summary.skippedOrFailed++;
      summary.errors.push({ projectId: project.id, error: errMsg });
    }
  }

  console.log(`\n============================================================`);
  console.log(`[Restitch]: Summary of Re-Stitch Operation:`);
  console.log(`  Total Projects:          ${summary.total}`);
  console.log(`  Deleted Stitched Files:  ${summary.cleaned}`);
  console.log(`  Successfully Stitched Video (UPSCALING_PENDING): ${summary.stitchedVideo}`);
  console.log(`  Successfully Stitched Audio (COMPLETED):         ${summary.stitchedAudio}`);
  console.log(`  Skipped or Failed:       ${summary.skippedOrFailed}`);
  if (summary.errors.length > 0) {
    console.log(`  Errors details:`);
    for (const e of summary.errors) {
      console.log(`    - Project ${e.projectId}: ${e.error}`);
    }
  }
  console.log(`============================================================`);
}

main()
  .catch((err) => {
    console.error("[Restitch Fatal Error]:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
