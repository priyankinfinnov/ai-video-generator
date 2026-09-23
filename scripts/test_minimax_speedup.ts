import path from "path";
import fs from "fs";
import { videoGenClient } from "../src/services/ai/videogen.client";

async function main() {
  console.log("=== Testing MiniMax H3 Video Generation with 2x VAE Speedup ===");
  const testOutputPath = path.resolve(process.cwd(), "storage", "test_h3_vae_speedup.mp4");
  const refImage = path.resolve(process.cwd(), "storage", "personas", "4", "ref_4.png");

  if (!fs.existsSync(refImage)) {
    throw new Error(`Reference image not found: ${refImage}`);
  }

  if (fs.existsSync(testOutputPath)) {
    fs.unlinkSync(testOutputPath);
  }

  const prompt = "<Picture 1> The speaker smiles warmly and nods thoughtfully while standing in a bright minimalist modern studio.";
  const duration = 2; // 2 seconds test generation

  console.log(`Reference image: ${refImage}`);
  console.log(`Prompt: ${prompt}`);
  console.log(`Duration: ${duration}s`);
  console.log(`Output: ${testOutputPath}`);

  const startTime = Date.now();
  await videoGenClient.generateVideo(
    prompt,
    refImage,
    testOutputPath,
    undefined, // default workflow h3-singularity-SLA-API.json
    duration
  );
  const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);

  if (fs.existsSync(testOutputPath)) {
    const stats = fs.statSync(testOutputPath);
    console.log(`\nSUCCESS! Video generated in ${elapsedSec}s. File size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
    console.log(`File path: ${testOutputPath}`);
  } else {
    throw new Error("Output video file was not created!");
  }
}

main().catch((err) => {
  console.error("Test video generation failed:", err);
  process.exit(1);
});
