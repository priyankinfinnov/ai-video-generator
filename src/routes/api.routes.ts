import { Router } from "express";
import { personaController } from "../controllers/persona.controller";
import { projectController } from "../controllers/project.controller";

const router = Router();

// Persona Routes
router.post("/personas", (req, res, next) => {
  personaController.createPersona(req, res).catch(next);
});
router.get("/personas/:id", (req, res, next) => {
  personaController.getPersonaById(req, res).catch(next);
});
router.get("/personas", (req, res, next) => {
  personaController.listPersonas(req, res).catch(next);
});

// Project Routes
router.post("/projects", (req, res, next) => {
  projectController.createProject(req, res).catch(next);
});
router.get("/projects/:id", (req, res, next) => {
  projectController.getProjectDetails(req, res).catch(next);
});
router.patch("/projects/:id", (req, res, next) => {
  projectController.updateProject(req, res).catch(next);
});

export default router;
