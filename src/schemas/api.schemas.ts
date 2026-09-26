import { z } from "zod";
import { ProjectType, ProjectLanguage } from "@prisma/client";

// Auth Schemas
export const signupSchema = z.object({
  email: z.string().trim().email("Invalid email address format"),
  password: z.string().min(6, "Password must be at least 6 characters long"),
  name: z.string().trim().min(1, "Name is required"),
  phoneNumber: z.string().trim().optional().nullable(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Invalid email address format"),
  password: z.string().min(1, "Password is required"),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(1, "Verification token is required"),
});

// Persona Schemas
export const createPersonaSchema = z.object({
  teamId: z.number().int().positive("teamId must be a positive integer"),
  name: z.string().trim().min(1, "Persona name is required"),
  topics: z.array(z.string().trim().min(1, "Topic cannot be empty")).min(1, "At least one topic is required"),
  characterSheetPath: z.string().trim().optional().nullable(),
  headPicturePath: z.string().trim().optional().nullable(),
  referenceAudioPath: z.string().trim().optional().nullable(),
  writingDnaPath: z.string().trim().optional().nullable(),
  visualDnaPath: z.string().trim().optional().nullable(),
  scriptPromptPath: z.string().trim().optional().nullable(),
  videoPromptPath: z.string().trim().optional().nullable(),
  scriptJudgePath: z.string().trim().optional().nullable(),
});

export const updatePersonaSchema = z
  .object({
    teamId: z.number().int().positive("teamId must be a positive integer").optional(),
    name: z.string().trim().min(1, "Persona name cannot be empty").optional(),
    topics: z.array(z.string().trim().min(1, "Topic cannot be empty")).min(1, "At least one topic is required").optional(),
    characterSheetPath: z.string().trim().optional().nullable(),
    headPicturePath: z.string().trim().optional().nullable(),
    referenceAudioPath: z.string().trim().optional().nullable(),
    writingDnaPath: z.string().trim().optional().nullable(),
    visualDnaPath: z.string().trim().optional().nullable(),
    scriptPromptPath: z.string().trim().optional().nullable(),
    videoPromptPath: z.string().trim().optional().nullable(),
    scriptJudgePath: z.string().trim().optional().nullable(),
  })
  .refine(
    (data) => {
      return (
        data.name !== undefined ||
        data.topics !== undefined ||
        data.characterSheetPath !== undefined ||
        data.headPicturePath !== undefined ||
        data.referenceAudioPath !== undefined ||
        data.writingDnaPath !== undefined ||
        data.visualDnaPath !== undefined ||
        data.scriptPromptPath !== undefined ||
        data.videoPromptPath !== undefined ||
        data.scriptJudgePath !== undefined
      );
    },
    {
      message: "At least one field must be provided to update",
    }
  );

// Project Schemas
export const createProjectSchema = z
  .object({
    teamId: z.number().int().positive("teamId must be a positive integer"),
    personaId: z.number().int().positive("personaId must be a positive integer"),
    rawInputText: z.string().trim().optional(),
    generatedScript: z.string().trim().optional(),
    roughLengthInMins: z.number().positive("roughLengthInMins must be greater than 0").optional(),
    type: z.nativeEnum(ProjectType).optional(),
    language: z.nativeEnum(ProjectLanguage).optional(),
    isPublished: z.boolean().optional(),
    publishedLink: z.string().trim().min(1).optional(),
  })
  .refine(
    (data) => {
      const hasRaw = typeof data.rawInputText === "string" && data.rawInputText.length > 0;
      const hasScript = typeof data.generatedScript === "string" && data.generatedScript.length > 0;
      return hasRaw || hasScript;
    },
    {
      message: "Missing required field: either rawInputText or generatedScript must be provided",
      path: ["rawInputText"],
    }
  );

// Shorts Schemas
export const createShortsProjectSchema = z.object({
  teamId: z.number().int().positive("teamId must be a positive integer"),
  videoProjectId: z.number().int().positive("videoProjectId must be a positive integer"),
});

// Team Member Schemas
export const addTeamMemberSchema = z.object({
  teamId: z.number().int().positive("teamId must be a positive integer"),
  email: z.string().trim().email("Invalid email address format"),
});
