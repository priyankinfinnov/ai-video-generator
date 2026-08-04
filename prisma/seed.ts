import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Persona 4 into database...");

  const persona4 = await prisma.persona.upsert({
    where: { id: 4 },
    update: {
      name: "Stickman Self Improve",
      topics: ["Self improvement"],
      referenceImages: ["storage/personas/4/ref_4.png"],
      referenceAudioPath: "storage/personas/4/ref-aud-male.mp3",
      writingDnaPath: "storage/personas/4/4_writing_dna.md",
      visualDnaPath: "storage/personas/4/4_visual_dna.md",
      scriptPromptPath: "storage/personas/4/4_script_prompt.md",
      videoPromptPath: "storage/personas/4/4_video_prompt.md",
    },
    create: {
      id: 4,
      name: "Stickman Self Improve",
      topics: ["Self improvement"],
      referenceImages: ["storage/personas/4/ref_4.png"],
      referenceAudioPath: "storage/personas/4/ref-aud-male.mp3",
      writingDnaPath: "storage/personas/4/4_writing_dna.md",
      visualDnaPath: "storage/personas/4/4_visual_dna.md",
      scriptPromptPath: "storage/personas/4/4_script_prompt.md",
      videoPromptPath: "storage/personas/4/4_video_prompt.md",
    },
  });

  console.log("Persona 4 successfully seeded:", persona4);
}

main()
  .catch((e) => {
    console.error("Error seeding database:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
