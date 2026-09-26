import { prisma } from "../src/config/db";
import bcrypt from "bcryptjs";
import { config } from "../src/config/env";

async function runMigration() {
  console.log("Starting safe database migration...");

  // 1. Check existing counts
  const beforeCounts = {
    personas: await prisma.persona.count(),
    projects: await prisma.videoProject.count(),
    parts: await prisma.videoPart.count(),
    assets: await prisma.videoPartAsset.count(),
    logs: await prisma.scriptIterationLog.count(),
    shortsProjects: await prisma.shortsProject.count(),
    shortsClips: await prisma.shortsClip.count(),
  };
  console.log("Counts before migration:", beforeCounts);

  // 2. Create Users table if not exists
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "Users" (
      "id" SERIAL PRIMARY KEY,
      "email" TEXT NOT NULL UNIQUE,
      "password" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "phoneNumber" TEXT,
      "isVerified" BOOLEAN NOT NULL DEFAULT false,
      "isEnabled" BOOLEAN NOT NULL DEFAULT true,
      "teamId" INTEGER,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log("Verified/created Users table.");

  // 3. Create Teams table if not exists
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "Teams" (
      "id" SERIAL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "adminUserId" INTEGER NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log("Verified/created Teams table.");

  // 4. Ensure initial User ID 1 exists
  const user1Exists: Array<{ id: number }> = await prisma.$queryRawUnsafe(`
    SELECT "id" FROM "Users" WHERE "id" = 1 LIMIT 1;
  `);

  if (user1Exists.length === 0) {
    const salt = await bcrypt.genSalt(10);
    const defaultPassword = "AdminPassword123!";
    const hashedPassword = await bcrypt.hash(defaultPassword + config.PASSWORD_PEPPER, salt);
    await prisma.$executeRawUnsafe(`
      INSERT INTO "Users" ("id", "email", "password", "name", "phoneNumber", "isVerified", "isEnabled", "createdAt", "updatedAt")
      VALUES (1, 'admin@system.local', $1, 'System Admin', NULL, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT ("id") DO NOTHING;
    `, hashedPassword);
    console.log("Created initial System Admin user (ID 1).");
  } else {
    console.log("User ID 1 already exists.");
  }

  // 5. Ensure initial Team ID 1 exists with adminUserId: 1
  const team1Exists: Array<{ id: number }> = await prisma.$queryRawUnsafe(`
    SELECT "id" FROM "Teams" WHERE "id" = 1 LIMIT 1;
  `);

  if (team1Exists.length === 0) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO "Teams" ("id", "name", "adminUserId", "createdAt", "updatedAt")
      VALUES (1, 'Default Team', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT ("id") DO NOTHING;
    `);
    console.log("Created initial Team (ID 1) with adminUserId: 1.");
  } else {
    console.log("Team ID 1 already exists.");
  }

  // 6. Connect User 1 to Team 1
  await prisma.$executeRawUnsafe(`
    UPDATE "Users" SET "teamId" = 1 WHERE "id" = 1;
  `);
  console.log("Connected User 1 to Team 1.");

  // 7. Add foreign keys between Users and Teams if not exist
  try {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Teams"
      DROP CONSTRAINT IF EXISTS "Teams_adminUserId_fkey",
      ADD CONSTRAINT "Teams_adminUserId_fkey"
      FOREIGN KEY ("adminUserId") REFERENCES "Users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Users"
      DROP CONSTRAINT IF EXISTS "Users_teamId_fkey",
      ADD CONSTRAINT "Users_teamId_fkey"
      FOREIGN KEY ("teamId") REFERENCES "Teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    `);
    console.log("Foreign key constraints between Users and Teams verified.");
  } catch (err) {
    console.warn("Notice during Users/Teams FK creation:", err);
  }

  // 8. Add teamId to all existing tables
  const tables = [
    { name: "Persona", fk: "Persona_teamId_fkey" },
    { name: "VideoProject", fk: "VideoProject_teamId_fkey" },
    { name: "VideoPart", fk: "VideoPart_teamId_fkey" },
    { name: "VideoPartAssets", fk: "VideoPartAssets_teamId_fkey" },
    { name: "ScriptIterationLogs", fk: "ScriptIterationLogs_teamId_fkey" },
    { name: "ShortsProjects", fk: "ShortsProjects_teamId_fkey" },
    { name: "ShortsClips", fk: "ShortsClips_teamId_fkey" },
  ];

  for (const table of tables) {
    // Check if column teamId exists
    const colExists: Array<{ column_name: string }> = await prisma.$queryRawUnsafe(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = '${table.name}' AND column_name = 'teamId';
    `);

    if (colExists.length === 0) {
      console.log(`Adding teamId column to ${table.name}...`);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "${table.name}" ADD COLUMN "teamId" INTEGER NOT NULL DEFAULT 1;
      `);
      console.log(`Added teamId column to ${table.name}.`);
    } else {
      console.log(`Column teamId already exists on ${table.name}.`);
      // Update any null values if any
      await prisma.$executeRawUnsafe(`
        UPDATE "${table.name}" SET "teamId" = 1 WHERE "teamId" IS NULL;
      `);
    }

    // Add foreign key constraint to Teams
    try {
      await prisma.$executeRawUnsafe(`
        ALTER TABLE "${table.name}"
        DROP CONSTRAINT IF EXISTS "${table.fk}",
        ADD CONSTRAINT "${table.fk}"
        FOREIGN KEY ("teamId") REFERENCES "Teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      `);
      console.log(`Added/verified FK ${table.fk} on ${table.name}.`);
    } catch (err) {
      console.warn(`Notice during FK creation on ${table.name}:`, err);
    }
  }

  // 9. Sync sequences for Users and Teams
  await prisma.$executeRawUnsafe(`
    SELECT setval(pg_get_serial_sequence('"Users"', 'id'), coalesce(max(id), 1)) FROM "Users";
  `);
  await prisma.$executeRawUnsafe(`
    SELECT setval(pg_get_serial_sequence('"Teams"', 'id'), coalesce(max(id), 1)) FROM "Teams";
  `);
  console.log("PostgreSQL sequences updated.");

  // 10. Verify counts after migration
  const afterCounts = {
    personas: await prisma.persona.count(),
    projects: await prisma.videoProject.count(),
    parts: await prisma.videoPart.count(),
    assets: await prisma.videoPartAsset.count(),
    logs: await prisma.scriptIterationLog.count(),
    shortsProjects: await prisma.shortsProject.count(),
    shortsClips: await prisma.shortsClip.count(),
  };
  console.log("Counts after migration:", afterCounts);

  let allMatch = true;
  for (const key of Object.keys(beforeCounts) as Array<keyof typeof beforeCounts>) {
    if (beforeCounts[key] !== afterCounts[key]) {
      console.error(`MISMATCH on ${key}: before=${beforeCounts[key]}, after=${afterCounts[key]}`);
      allMatch = false;
    }
  }

  if (allMatch) {
    console.log("SUCCESS: All existing data preserved 100%!");
  } else {
    throw new Error("Data count mismatch detected!");
  }
}

runMigration()
  .catch((err) => {
    console.error("Migration error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
