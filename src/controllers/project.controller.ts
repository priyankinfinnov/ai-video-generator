import { Request, Response } from "express";
import { pipelineService } from "../services/pipeline.service";

export class ProjectController {
  async createProject(req: Request, res: Response): Promise<void> {
    try {
      const { personaId, rawInputText, generatedScript, roughLengthInMins } = req.body as {
        personaId?: number;
        rawInputText?: string;
        generatedScript?: string;
        roughLengthInMins?: number;
      };

      if (personaId === undefined || typeof personaId !== "number" || isNaN(personaId)) {
        res.status(400).json({ error: "Missing or invalid required field: personaId (number)" });
        return;
      }

      const hasRawInput = typeof rawInputText === "string" && rawInputText.trim() !== "";
      const hasGeneratedScript = typeof generatedScript === "string" && generatedScript.trim() !== "";

      if (!hasRawInput && !hasGeneratedScript) {
        res.status(400).json({ error: "Missing required field: either rawInputText or generatedScript must be provided" });
        return;
      }

      if (roughLengthInMins !== undefined && (typeof roughLengthInMins !== "number" || isNaN(roughLengthInMins) || roughLengthInMins <= 0)) {
        res.status(400).json({ error: "Invalid field: roughLengthInMins must be a positive number" });
        return;
      }

      const project = await pipelineService.createProject(
        personaId,
        hasRawInput ? rawInputText.trim() : undefined,
        roughLengthInMins,
        hasGeneratedScript ? generatedScript.trim() : undefined
      );
      res.status(201).json({ project });
    } catch (error) {
      console.error("[ProjectController.createProject error]:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      if (errorMessage.includes("not found")) {
        res.status(404).json({ error: errorMessage });
        return;
      }
      res.status(500).json({
        error: "Failed to create video project",
        message: errorMessage
      });
    }
  }

  async getProjectDetails(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) {
        res.status(400).json({ error: "Invalid project ID" });
        return;
      }

      const result = await pipelineService.getProjectDetails(id);
      if (!result.project) {
        res.status(404).json({ error: "Project not found" });
        return;
      }

      res.status(200).json(result);
    } catch (error) {
      console.error("[ProjectController.getProjectDetails error]:", error);
      res.status(500).json({ error: "Failed to retrieve project details" });
    }
  }
}

export const projectController = new ProjectController();
