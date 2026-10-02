import { Router, Request, Response } from "express";
import swaggerUi from "swagger-ui-express";
import { config } from "../config/env";

export const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "AI Video Generator REST & Auth API",
    version: "1.0.0",
    description:
      "Enterprise video creation backend with JWT authentication, team tenancy, video project pipeline, and shorts conversion.",
  },
  servers: [
    {
      url: `http://localhost:${config.PORT || 6001}`,
      description: "Local Development API Server",
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "JWT access token obtained from /api/auth/login (valid for 1 month).",
      },
    },
    parameters: {
      TeamIdQuery: {
        name: "teamId",
        in: "query",
        required: false,
        schema: { type: "integer" },
        description: "Team ID to scope the operation (alternatively provide via X-Team-ID header or request body)",
      },
      TeamIdHeader: {
        name: "x-team-id",
        in: "header",
        required: false,
        schema: { type: "integer" },
        description: "Team ID to scope the operation (alternatively provide via query parameter teamId or request body)",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        required: ["error", "message", "statusCode"],
        properties: {
          error: { type: "string", example: "Bad Request" },
          message: { type: "string", example: "Descriptive explanation of the error" },
          statusCode: { type: "integer", example: 400 },
          details: { type: "object", nullable: true },
        },
      },
      PaginationMeta: {
        type: "object",
        properties: {
          page: { type: "integer", example: 1 },
          limit: { type: "integer", example: 10 },
          totalCount: { type: "integer", example: 42 },
          totalPages: { type: "integer", example: 5 },
          hasNextPage: { type: "boolean", example: true },
          hasPrevPage: { type: "boolean", example: false },
        },
      },
      SignupRequest: {
        type: "object",
        required: ["email", "password", "name"],
        properties: {
          email: { type: "string", format: "email", example: "creator@example.com" },
          password: { type: "string", minLength: 6, example: "Secret123!" },
          name: { type: "string", example: "Alex Mercer" },
          phoneNumber: { type: "string", nullable: true, example: "+1-555-0199" },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email", example: "creator@example.com" },
          password: { type: "string", example: "Secret123!" },
        },
      },
      VerifyEmailRequest: {
        type: "object",
        required: ["token"],
        properties: {
          token: { type: "string", example: "eyJhbGciOiJIUzI1NiIsInR5cCI6..." },
        },
      },
      CreatePersonaRequest: {
        type: "object",
        required: ["name", "topics", "teamId"],
        properties: {
          name: { type: "string", example: "Tech Explainer" },
          topics: {
            type: "array",
            items: { type: "string" },
            example: ["AI Developments", "Software Architecture"],
          },
          teamId: { type: "integer", example: 1, description: "ID of the team owning the persona" },
          characterSheetPath: { type: "string", nullable: true },
          headPicturePath: { type: "string", nullable: true },
          referenceAudioPath: { type: "string", nullable: true },
          writingDnaPath: { type: "string", nullable: true },
          visualDnaPath: { type: "string", nullable: true },
          scriptPromptPath: { type: "string", nullable: true },
          videoPromptPath: { type: "string", nullable: true },
          scriptJudgePath: { type: "string", nullable: true },
        },
      },
      UpdatePersonaRequest: {
        type: "object",
        description: "Payload to update an existing persona. Provide at least one field to update.",
        properties: {
          teamId: { type: "integer", example: 1, description: "ID of the team owning the persona" },
          name: { type: "string", example: "Tech Explainer Updated" },
          topics: {
            type: "array",
            items: { type: "string" },
            example: ["AI Developments", "Software Architecture", "Quantum Computing"],
          },
          characterSheetPath: { type: "string", nullable: true },
          headPicturePath: { type: "string", nullable: true },
          referenceAudioPath: { type: "string", nullable: true },
          writingDnaPath: { type: "string", nullable: true },
          visualDnaPath: { type: "string", nullable: true },
          scriptPromptPath: { type: "string", nullable: true },
          videoPromptPath: { type: "string", nullable: true },
          scriptJudgePath: { type: "string", nullable: true },
        },
      },
      CreateProjectRequest: {
        type: "object",
        required: ["personaId", "teamId"],
        properties: {
          personaId: { type: "integer", example: 1 },
          teamId: { type: "integer", example: 1, description: "ID of the team owning the project" },
          rawInputText: { type: "string", example: "Explain quantum computing in simple terms." },
          generatedScript: { type: "string", nullable: true },
          roughLengthInMins: { type: "number", example: 3.5 },
          type: {
            type: "string",
            enum: ["FULL_AI_GENERATED_VIDEO", "AUDIOBOOK", "TALKING_HEAD_VIDEO", "REMOTION_VIDEO"],
            default: "FULL_AI_GENERATED_VIDEO",
          },
          language: {
            type: "string",
            enum: ["ENGLISH", "GERMAN", "SPANISH"],
            default: "ENGLISH",
          },
          isPublished: { type: "boolean", default: false },
          publishedLink: { type: "string", nullable: true },
        },
      },
      CreateShortsProjectRequest: {
        type: "object",
        required: ["videoProjectId", "teamId"],
        properties: {
          videoProjectId: { type: "integer", example: 10 },
          teamId: { type: "integer", example: 1, description: "ID of the team owning the project" },
        },
      },
      AddTeamMemberRequest: {
        type: "object",
        required: ["email", "teamId"],
        properties: {
          email: { type: "string", format: "email", example: "collaborator@example.com" },
          teamId: { type: "integer", example: 1, description: "ID of the team" },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        summary: "API Health Check",
        tags: ["System"],
        responses: {
          200: { description: "API server is healthy and responsive" },
        },
      },
    },
    "/api/auth/signup": {
      post: {
        summary: "User Registration",
        description:
          "Registers a new user, hashes password one-way with secret pepper, automatically provisions a dedicated Team for the user, and generates a one-time verification JWT token (logged to server logs).",
        tags: ["Authentication"],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/SignupRequest" } } },
        },
        responses: {
          201: { description: "User registered successfully; verification token dispatched" },
          400: { description: "Validation error" },
          409: { description: "Email already registered" },
        },
      },
    },
    "/api/auth/verify": {
      get: {
        summary: "Verify Email via One-Time Token (Link Visit)",
        description:
          "Visits the one-time verification JWT link to verify user email and enable login.",
        tags: ["Authentication"],
        parameters: [
          {
            name: "token",
            in: "query",
            required: true,
            schema: { type: "string" },
            description: "The one-time JWT verification token",
          },
        ],
        responses: {
          200: { description: "Email successfully verified" },
          400: { description: "Invalid or expired verification token" },
        },
      },
      post: {
        summary: "Verify Email via POST Token",
        tags: ["Authentication"],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/VerifyEmailRequest" } } },
        },
        responses: {
          200: { description: "Email successfully verified" },
          400: { description: "Invalid or expired verification token" },
        },
      },
    },
    "/api/auth/login": {
      post: {
        summary: "User Login",
        description:
          "Authenticates user by email & password, verifying the account is enabled and verified, returning a 1-month JWT token.",
        tags: ["Authentication"],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/LoginRequest" } } },
        },
        responses: {
          200: { description: "Login successful, returns 1-month JWT access token" },
          401: { description: "Invalid email or password" },
          403: { description: "Account is disabled or unverified" },
        },
      },
    },
    "/api/auth/me": {
      get: {
        summary: "Current Authenticated User Profile",
        tags: ["Authentication"],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Returns authenticated user and active team info" },
          401: { description: "Unauthorized" },
        },
      },
    },
    "/api/users": {
      get: {
        summary: "List Users in Team (Paginated)",
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of team members" },
          401: { description: "Unauthorized" },
        },
      },
    },
    "/api/users/{id}": {
      get: {
        summary: "Get User By ID",
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
        responses: {
          200: { description: "User details" },
          404: { description: "User not found" },
        },
      },
    },
    "/api/users/{id}/status": {
      patch: {
        summary: "Update User Status (Enable/Disable)",
        description: "Admin user can enable or disable a user in their team.",
        tags: ["Users"],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["isEnabled"],
                properties: { isEnabled: { type: "boolean" } },
              },
            },
          },
        },
        responses: {
          200: { description: "User status updated" },
          403: { description: "Forbidden - only admin can modify user status" },
        },
      },
    },
    "/api/teams/current": {
      get: {
        summary: "Get Current Team Details",
        description: "Retrieves details of the authenticated user's current team, members, and asset statistics.",
        tags: ["Teams"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Team details and member roster" },
          401: { description: "Unauthorized" },
        },
      },
    },
    "/api/teams/members": {
      post: {
        summary: "Add User to Current Team",
        description: "Admin user adds an existing user to their team by email.",
        tags: ["Teams"],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/AddTeamMemberRequest" } } },
        },
        responses: {
          200: { description: "User successfully added to team" },
          400: { description: "User not found or already in team" },
          403: { description: "Forbidden - admin only" },
        },
      },
    },
    "/api/personas": {
      post: {
        summary: "Create Creator Persona",
        tags: ["Personas"],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/CreatePersonaRequest" } } },
        },
        responses: {
          201: { description: "Persona created successfully" },
          400: { description: "Validation error" },
        },
      },
      get: {
        summary: "List Personas (Paginated)",
        tags: ["Personas"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of personas" },
        },
      },
    },
    "/api/personas/{id}": {
      get: {
        summary: "Get Persona by ID",
        tags: ["Personas"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Persona details" },
          404: { description: "Persona not found" },
        },
      },
      patch: {
        summary: "Update Persona",
        description: "Updates an existing creator persona by ID.",
        tags: ["Personas"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/UpdatePersonaRequest" } } },
        },
        responses: {
          200: { description: "Persona updated successfully" },
          400: { description: "Validation error" },
          404: { description: "Persona not found" },
        },
      },
      delete: {
        summary: "Delete Persona",
        tags: ["Personas"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Persona deleted successfully" },
          404: { description: "Persona not found" },
        },
      },
    },
    "/api/projects": {
      post: {
        summary: "Create Video Project",
        tags: ["Projects"],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/CreateProjectRequest" } } },
        },
        responses: {
          201: { description: "Project created in PENDING state" },
          400: { description: "Validation error" },
        },
      },
      get: {
        summary: "List Video Projects (Paginated)",
        tags: ["Projects"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of video projects" },
        },
      },
    },
    "/api/projects/{id}": {
      get: {
        summary: "Get Video Project Details & Parts",
        tags: ["Projects"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Project details with parts and assets" },
          404: { description: "Project not found" },
        },
      },
      patch: {
        summary: "Update Video Project",
        tags: ["Projects"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Project updated successfully" },
          404: { description: "Project not found" },
        },
      },
      delete: {
        summary: "Delete Video Project",
        tags: ["Projects"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Project deleted successfully" },
          404: { description: "Project not found" },
        },
      },
    },
    "/api/projects/{id}/upload": {
      post: {
        summary: "Directly Upload Video Project to YouTube",
        tags: ["Projects"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
        ],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  teamId: { type: "integer" },
                  platform: { type: "string", enum: ["YOUTUBE"], default: "YOUTUBE" },
                  uploadType: { type: "string", enum: ["DRAFT", "ACTUAL_POST"], default: "DRAFT" },
                  customTitle: { type: "string", example: "Custom Video Title" },
                  customTags: { type: "array", items: { type: "string" }, example: ["ai", "video"] },
                  titlePrefix: { type: "string", example: "Exclusive" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Project uploaded successfully" },
          400: { description: "Bad Request (e.g. project not COMPLETED or no connected YouTube account)" },
          404: { description: "Project not found" },
          409: { description: "Project is currently being uploaded" },
        },
      },
    },
    "/api/shorts-projects": {
      post: {
        summary: "Create Shorts Project from Video Project",
        tags: ["Shorts"],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/CreateShortsProjectRequest" } } },
        },
        responses: {
          201: { description: "Shorts project created in PENDING state" },
          400: { description: "Validation error" },
        },
      },
      get: {
        summary: "List Shorts Projects (Paginated)",
        tags: ["Shorts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
          { name: "videoProjectId", in: "query", schema: { type: "integer" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of shorts projects" },
        },
      },
    },
    "/api/shorts-projects/{id}": {
      get: {
        summary: "Get Shorts Project Details & Clips",
        tags: ["Shorts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Shorts project details" },
          404: { description: "Shorts project not found" },
        },
      },
      delete: {
        summary: "Delete Shorts Project",
        tags: ["Shorts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Shorts project deleted" },
          404: { description: "Shorts project not found" },
        },
      },
    },
    "/api/video-parts": {
      get: {
        summary: "List Video Parts (Paginated)",
        tags: ["Video Parts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
          { name: "videoProjectId", in: "query", schema: { type: "integer" }, description: "Filter by video project ID" },
          { name: "projectId", in: "query", schema: { type: "integer" }, description: "Alias for videoProjectId" },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of video parts" },
          400: { description: "Invalid parameters" },
          404: { description: "Video project not found" },
        },
      },
    },
    "/api/video-parts/{id}": {
      get: {
        summary: "Get Video Part Details",
        tags: ["Video Parts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Video part details" },
          404: { description: "Video part not found" },
        },
      },
    },
    "/api/video-part-assets": {
      get: {
        summary: "List Video Part Assets (Paginated)",
        tags: ["Video Part Assets"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
          { name: "videoProjectId", in: "query", schema: { type: "integer" }, description: "Filter by video project ID" },
          { name: "projectId", in: "query", schema: { type: "integer" }, description: "Alias for videoProjectId" },
          { name: "videoPartId", in: "query", schema: { type: "integer" }, description: "Filter by video part ID" },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of video part assets" },
          400: { description: "Invalid parameters" },
          404: { description: "Video project or part not found" },
        },
      },
    },
    "/api/video-part-assets/{id}": {
      get: {
        summary: "Get Video Part Asset Details",
        tags: ["Video Part Assets"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Video part asset details" },
          404: { description: "Video part asset not found" },
        },
      },
    },
    "/api/script-iteration-logs": {
      get: {
        summary: "List Script Iteration Logs (Paginated)",
        tags: ["Script Iteration Logs"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
          { name: "videoProjectId", in: "query", schema: { type: "integer" }, description: "Filter by video project ID" },
          { name: "projectId", in: "query", schema: { type: "integer" }, description: "Alias for videoProjectId" },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of script iteration logs" },
          400: { description: "Invalid parameters" },
          404: { description: "Video project not found" },
        },
      },
    },
    "/api/script-iteration-logs/{id}": {
      get: {
        summary: "Get Script Iteration Log Details",
        tags: ["Script Iteration Logs"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Script iteration log details" },
          404: { description: "Script iteration log not found" },
        },
      },
    },
    "/api/shorts-clips": {
      get: {
        summary: "List Shorts Clips (Paginated)",
        tags: ["Shorts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
          { name: "videoProjectId", in: "query", schema: { type: "integer" }, description: "Filter by video project ID" },
          { name: "projectId", in: "query", schema: { type: "integer" }, description: "Alias for videoProjectId" },
          { name: "shortsProjectId", in: "query", schema: { type: "integer" }, description: "Filter by shorts project ID" },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of shorts clips" },
          400: { description: "Invalid parameters" },
          404: { description: "Project not found" },
        },
      },
    },
    "/api/shorts-clips/{id}": {
      get: {
        summary: "Get Shorts Clip Details",
        tags: ["Shorts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
        ],
        responses: {
          200: { description: "Shorts clip details" },
          404: { description: "Shorts clip not found" },
        },
      },
    },
    "/api/shorts-clips/{id}/upload": {
      post: {
        summary: "Directly Upload Shorts Clip to YouTube or Instagram",
        tags: ["Shorts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["platform"],
                properties: {
                  teamId: { type: "integer" },
                  platform: { type: "string", enum: ["YOUTUBE", "INSTAGRAM"] },
                  uploadType: { type: "string", enum: ["DRAFT", "ACTUAL_POST"], default: "ACTUAL_POST" },
                  customTitle: { type: "string", example: "Viral Hook #Shorts" },
                  customCaption: { type: "string", example: "Check this out! #Viral #Reels" },
                  customTags: { type: "array", items: { type: "string" }, example: ["shorts", "viral"] },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Shorts clip uploaded successfully" },
          400: { description: "Bad Request (e.g. clip not COMPLETED or no connected social account)" },
          404: { description: "Shorts clip not found" },
          409: { description: "Clip is currently being uploaded" },
        },
      },
    },
    "/api/automations": {
      post: {
        summary: "Create Persona Automation Rule",
        tags: ["Automations"],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["teamId", "personaId", "platform", "targetType"],
                properties: {
                  name: { type: "string", example: "US EST Morning Shorts Automation" },
                  teamId: { type: "integer" },
                  personaId: { type: "integer" },
                  platform: { type: "string", enum: ["YOUTUBE", "INSTAGRAM"] },
                  targetType: { type: "string", enum: ["LONG_FORM_VIDEO", "SHORTS_CLIP"] },
                  uploadType: { type: "string", enum: ["DRAFT", "ACTUAL_POST"], default: "DRAFT" },
                  frequency: { type: "string", enum: ["IMMEDIATE", "DAILY", "EVERY_X_HOURS", "WEEKLY", "MULTIPLE_TIMES_DAILY", "MULTIPLE_TIMES_WEEKLY"], default: "DAILY" },
                  timeRangeStart: { type: "string", example: "14:00" },
                  timeRangeEnd: { type: "string", example: "18:00" },
                  cooldownHours: { type: "integer", default: 24 },
                  postsPerPeriod: { type: "integer", default: 1, example: 3 },
                  isEnabled: { type: "boolean", default: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Automation created successfully" },
          400: { description: "Bad Request" },
        },
      },
      get: {
        summary: "List Automations",
        tags: ["Automations"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/TeamIdQuery" },
          { $ref: "#/components/parameters/TeamIdHeader" },
          { name: "personaId", in: "query", schema: { type: "integer" } },
          { name: "platform", in: "query", schema: { type: "string", enum: ["YOUTUBE", "INSTAGRAM"] } },
          { name: "targetType", in: "query", schema: { type: "string", enum: ["LONG_FORM_VIDEO", "SHORTS_CLIP"] } },
          { name: "isEnabled", in: "query", schema: { type: "boolean" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Paginated list of automations" },
        },
      },
    },
    "/api/automations/{id}": {
      get: {
        summary: "Get Automation Details & Cooldown Status",
        tags: ["Automations"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
        ],
        responses: {
          200: { description: "Automation details and current cooldown status" },
          404: { description: "Automation not found" },
        },
      },
      patch: {
        summary: "Update Automation Configuration",
        tags: ["Automations"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
        ],
        responses: {
          200: { description: "Automation updated successfully" },
        },
      },
      delete: {
        summary: "Delete Automation Rule",
        tags: ["Automations"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
        ],
        responses: {
          200: { description: "Automation deleted successfully" },
        },
      },
    },
"/api/auth/youtube/url": {
      get: {
        summary: "Initiate YouTube OAuth (Get Authorization URL)",
        tags: ["Social Accounts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "personaId", in: "query", required: true, schema: { type: "integer" }, description: "Persona ID" },
          { $ref: "#/components/parameters/TeamIdQuery" },
        ],
        responses: {
          200: {
            description: "Consent URL generated successfully",
            content: { "application/json": { schema: { type: "object", properties: { url: { type: "string" } } } } },
          },
          400: { description: "Invalid personaId or missing teamId" },
        },
      },
    },
    "/api/auth/instagram/url": {
      get: {
        summary: "Initiate Instagram OAuth (Get Authorization URL)",
        tags: ["Social Accounts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "personaId", in: "query", required: true, schema: { type: "integer" }, description: "Persona ID" },
          { $ref: "#/components/parameters/TeamIdQuery" },
        ],
        responses: {
          200: {
            description: "Consent URL generated successfully",
            content: { "application/json": { schema: { type: "object", properties: { url: { type: "string" } } } } },
          },
          400: { description: "Invalid personaId or missing teamId" },
        },
      },
    },
    "/api/personas/{personaId}/social-accounts": {
      get: {
        summary: "List Connected Social Accounts for Persona",
        tags: ["Social Accounts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "personaId", in: "path", required: true, schema: { type: "integer" } },
          { $ref: "#/components/parameters/TeamIdQuery" },
        ],
        responses: {
          200: {
            description: "List of connected social accounts",
            content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { type: "object" } } } } } },
          },
        },
      },
    },
    "/api/personas/{personaId}/social-accounts/{platform}": {
      delete: {
        summary: "Disconnect Social Account Platform for Persona",
        tags: ["Social Accounts"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "personaId", in: "path", required: true, schema: { type: "integer" } },
          { name: "platform", in: "path", required: true, schema: { type: "string", enum: ["YOUTUBE", "INSTAGRAM"] } },
          { $ref: "#/components/parameters/TeamIdQuery" },
        ],
        responses: {
          200: { description: "Account disconnected successfully" },
        },
      },
    },
    "/api/automations/{id}/trigger": {
      post: {
        summary: "Trigger Manual Automation Execution",
        tags: ["Automations"],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "integer" } },
        ],
        responses: {
          200: { description: "Execution triggered" },
        },
      },
    },
  },
};

/**
 * Creates an Express router that mounts Swagger UI and the OpenAPI JSON document.
 */
export function createSwaggerRouter(): Router {
  const router = Router();

  // Serve raw OpenAPI JSON document
  router.get("/docs.json", (_req: Request, res: Response) => {
    res.setHeader("Content-Type", "application/json");
    res.json(swaggerSpec);
  });

  // Serve Swagger UI
  router.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    customSiteTitle: "AI Video Generator API Documentation",
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
    },
  }));

  return router;
}
