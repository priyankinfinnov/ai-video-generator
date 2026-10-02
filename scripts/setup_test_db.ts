import { execSync } from "child_process";
import path from "path";
import fs from "fs";

// Force NODE_ENV to test
process.env.NODE_ENV = "test";

// Load environment configuration after forcing NODE_ENV=test
import { config } from "../src/config/env";

async function setupTestDb() {
  console.log("================================================================");
  console.log("🧪 Setting up Isolated Test Database (NODE_ENV=test)");
  console.log("================================================================");
  console.log(`Target Database URL: ${config.DATABASE_URL.replace(/:[^:@]+@/, ":****@")}`);
  console.log(`Environment:        ${config.NODE_ENV}`);
  console.log(`Test Port:          ${config.PORT}`);
  console.log(`Test Storage Dir:   ${config.ASSET_STORE_DIR}`);
  console.log("================================================================");

  // Extra safety check
  if (!config.DATABASE_URL.includes("ai_video_generator_test")) {
    console.error("❌ ERROR: Setup target is NOT ai_video_generator_test. Aborting to protect dev database!");
    process.exit(1);
  }

  // Ensure test storage directories exist
  const assetDir = path.resolve(config.ASSET_STORE_DIR);
  const exportDir = path.resolve(config.EXPORT_BASE_DIR);
  if (!fs.existsSync(assetDir)) fs.mkdirSync(assetDir, { recursive: true });
  if (!fs.existsSync(exportDir)) fs.mkdirSync(exportDir, { recursive: true });

  try {
    console.log("🔄 Synchronizing Prisma schema to test database...");
    execSync("npx prisma db push --accept-data-loss", {
      stdio: "inherit",
      env: { ...process.env, NODE_ENV: "test" },
    });
    console.log("\n✅ Test database synchronized successfully!");
  } catch (error) {
    console.error("\n❌ Failed to synchronize test database:", error);
    process.exit(1);
  }
}

setupTestDb();
