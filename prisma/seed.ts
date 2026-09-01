import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Persona 1 into database...");

  const persona1 = await prisma.persona.upsert({
    where: { id: 1 },
    update: {
      name: "2D Flat Vector",
      topics: ["Self improvement"],
      characterSheetPath: "storage/personas/1/1_character_sheet_with_bow_tie.jpg",
      headPicturePath: "storage/personas/1/1_head_picture.png",
      referenceAudioPath: "storage/personas/1/ref-aud-male.mp3",
      writingDnaPath: "storage/personas/1/1_writing_dna.md",
      visualDnaPath: "storage/personas/1/1_visual_dna.md",
      scriptPromptPath: "storage/personas/1/1_script_prompt.md",
      videoPromptPath: "storage/personas/1/1_video_prompt.md",
      scriptJudgePath: "storage/personas/1/1_script_judge.md",
    },
    create: {
      id: 1,
      name: "2D Flat Vector",
      topics: ["Self improvement"],
      characterSheetPath: "storage/personas/1/1_character_sheet_with_bow_tie.jpg",
      headPicturePath: "storage/personas/1/1_head_picture.png",
      referenceAudioPath: "storage/personas/1/ref-aud-male.mp3",
      writingDnaPath: "storage/personas/1/1_writing_dna.md",
      visualDnaPath: "storage/personas/1/1_visual_dna.md",
      scriptPromptPath: "storage/personas/1/1_script_prompt.md",
      videoPromptPath: "storage/personas/1/1_video_prompt.md",
      scriptJudgePath: "storage/personas/1/1_script_judge.md",
    },
  });

  console.log("Persona 1 successfully seeded:", persona1);

  console.log("Seeding Persona 4 into database...");

  const persona4 = await prisma.persona.upsert({
    where: { id: 4 },
    update: {
      name: "Stickman Self Improve",
      topics: ["Self improvement"],
      characterSheetPath: "storage/personas/4/ref_4.png",
      headPicturePath: "storage/personas/1/1_head_picture.png",
      referenceAudioPath: "storage/personas/4/ref-aud-male.mp3",
      writingDnaPath: "storage/personas/4/4_writing_dna.md",
      visualDnaPath: "storage/personas/4/4_visual_dna.md",
      scriptPromptPath: "storage/personas/4/4_script_prompt.md",
      videoPromptPath: "storage/personas/4/4_video_prompt.md",
      scriptJudgePath: "storage/personas/1/1_script_judge.md",
    },
    create: {
      id: 4,
      name: "Stickman Self Improve",
      topics: ["Self improvement"],
      characterSheetPath: "storage/personas/4/ref_4.png",
      headPicturePath: "storage/personas/1/1_head_picture.png",
      referenceAudioPath: "storage/personas/4/ref-aud-male.mp3",
      writingDnaPath: "storage/personas/4/4_writing_dna.md",
      visualDnaPath: "storage/personas/4/4_visual_dna.md",
      scriptPromptPath: "storage/personas/4/4_script_prompt.md",
      videoPromptPath: "storage/personas/4/4_video_prompt.md",
      scriptJudgePath: "storage/personas/1/1_script_judge.md",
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
