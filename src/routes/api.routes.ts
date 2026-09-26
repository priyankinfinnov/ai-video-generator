import { Router } from "express";
import { personaController } from "../controllers/persona.controller";
import { projectController } from "../controllers/project.controller";
import { shortsController } from "../controllers/shorts.controller";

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
router.delete("/personas/:id", (req, res, next) => {
  personaController.deletePersona(req, res).catch(next);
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
router.delete("/projects/:id", (req, res, next) => {
  projectController.deleteProject(req, res).catch(next);
});

// Shorts Routes
router.post("/shorts-projects", (req, res, next) => {
  shortsController.createShortsProject(req, res).catch(next);
});
router.get("/shorts-projects/:id", (req, res, next) => {
  shortsController.getShortsProject(req, res).catch(next);
});
router.get("/shorts-projects", (req, res, next) => {
  shortsController.listShortsProjects(req, res).catch(next);
});
router.delete("/shorts-projects/:id", (req, res, next) => {
  shortsController.deleteShortsProject(req, res).catch(next);
});
router.get("/shorts-clips/:id", (req, res, next) => {
  shortsController.getShortsClip(req, res).catch(next);
});

export default router;

