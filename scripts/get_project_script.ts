import { prisma } from "../src/config/db";

async function main() {
  const projectIdArg = process.argv[2];
  if (!projectIdArg) {
    console.error("Usage: npx tsx scripts/get_project_script.ts <projectId>");
    process.exit(1);
  }

  const projectId = parseInt(projectIdArg, 10);
  if (isNaN(projectId)) {
    console.error(`Invalid projectId: "${projectIdArg}". Must be a number.`);
    process.exit(1);
  }

  const project = await prisma.videoProject.findUnique({
    where: { id: projectId },
    include: {
      persona: true,
      parts: {
        orderBy: { sequenceNumber: "asc" }
      }
    }
  });

  if (!project) {
    console.error(`Project ${projectId} not found in database.`);
    process.exit(1);
  }

  let fullScript = project.generatedScript || "";
  if (!fullScript.trim() && project.parts.length > 0) {
    fullScript = project.parts.map(p => p.partText).join(" ");
  }

  // Calculate cumulative chapter markers if audio durations are present
  let cumulativeSeconds = 0;
  const chapters = project.parts.map((p) => {
    const minutes = Math.floor(cumulativeSeconds / 60);
    const seconds = Math.floor(cumulativeSeconds % 60);
    const timestamp = `${minutes}:${seconds.toString().padStart(2, "0")}`;
    const duration = p.audioDuration || 0;
    cumulativeSeconds += duration;
    return {
      sequenceNumber: p.sequenceNumber,
      timestamp,
      duration: duration > 0 ? `${duration.toFixed(1)}s` : "pending",
      textSnippet: p.partText.slice(0, 80)
    };
  });

  const output = {
    projectId: project.id,
    personaId: project.personaId,
    personaName: project.persona?.name || "Unknown",
    rawInputText: project.rawInputText,
    type: project.type,
    language: project.language,
    status: project.status,
    wordCount: project.wordCount || (fullScript ? fullScript.trim().split(/\s+/).length : 0),
    roughLengthInMins: project.roughLengthInMins,
    partsCount: project.parts.length,
    chapters,
    fullScript
  };

  console.log(JSON.stringify(output, null, 2));
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Error fetching project script:", err);
  await prisma.$disconnect();
  process.exit(1);
});
