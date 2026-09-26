import { Router } from "express";
import { authController } from "../controllers/auth.controller";
import { userController } from "../controllers/user.controller";
import { teamController } from "../controllers/team.controller";
import { personaController } from "../controllers/persona.controller";
import { projectController } from "../controllers/project.controller";
import { shortsController } from "../controllers/shorts.controller";
import { authenticateJwt } from "../middlewares/auth.middleware";
import { requireTeamAccess } from "../middlewares/team.middleware";
import { validateBody } from "../middlewares/validation.middleware";
import { createSwaggerRouter } from "../docs/swagger";
import {
  authLoginLimiter,
  authSignupLimiter,
  authVerifyLimiter,
} from "../middlewares/rateLimiter.middleware";
import {
  signupSchema,
  loginSchema,
  verifyEmailSchema,
  createPersonaSchema,
  updatePersonaSchema,
  createProjectSchema,
  createShortsProjectSchema,
  addTeamMemberSchema,
} from "../schemas/api.schemas";

const router = Router();

// Swagger Documentation (Public)
router.use("/", createSwaggerRouter());

// Public Authentication Routes (Protected by In-Memory Rate Limiters)
router.post("/auth/signup", authSignupLimiter, validateBody(signupSchema), (req, res, next) => {
  authController.signup(req, res).catch(next);
});

router.get("/auth/verify", authVerifyLimiter, (req, res, next) => {
  authController.verifyEmail(req, res).catch(next);
});

router.post("/auth/verify", authVerifyLimiter, validateBody(verifyEmailSchema), (req, res, next) => {
  authController.verifyEmail(req, res).catch(next);
});

router.post("/auth/login", authLoginLimiter, validateBody(loginSchema), (req, res, next) => {
  authController.login(req, res).catch(next);
});

// All routes below this line require valid JWT authentication & active user check
router.use(authenticateJwt);

// Authenticated User Routes (Exempt from requiring teamId)
router.get("/auth/me", (req, res, next) => {
  authController.getMe(req, res).catch(next);
});

router.get("/users", (req, res, next) => {
  userController.listUsers(req, res).catch(next);
});

router.get("/users/:id", (req, res, next) => {
  userController.getUserById(req, res).catch(next);
});

router.patch("/users/:id/status", (req, res, next) => {
  userController.setUserStatus(req, res).catch(next);
});

// Team Routes (Require Team Access Verification)
router.get("/teams/current", requireTeamAccess, (req, res, next) => {
  teamController.getCurrentTeam(req, res).catch(next);
});

router.post("/teams/members", requireTeamAccess, validateBody(addTeamMemberSchema), (req, res, next) => {
  teamController.addMember(req, res).catch(next);
});

// Persona Routes (Scoped to Team)
router.post("/personas", requireTeamAccess, validateBody(createPersonaSchema), (req, res, next) => {
  personaController.createPersona(req, res).catch(next);
});

router.get("/personas/:id", requireTeamAccess, (req, res, next) => {
  personaController.getPersonaById(req, res).catch(next);
});

router.get("/personas", requireTeamAccess, (req, res, next) => {
  personaController.listPersonas(req, res).catch(next);
});

router.patch("/personas/:id", requireTeamAccess, validateBody(updatePersonaSchema), (req, res, next) => {
  personaController.updatePersona(req, res).catch(next);
});

router.delete("/personas/:id", requireTeamAccess, (req, res, next) => {
  personaController.deletePersona(req, res).catch(next);
});

// Project Routes (Scoped to Team)
router.post("/projects", requireTeamAccess, validateBody(createProjectSchema), (req, res, next) => {
  projectController.createProject(req, res).catch(next);
});

router.get("/projects", requireTeamAccess, (req, res, next) => {
  projectController.listProjects(req, res).catch(next);
});

router.get("/projects/:id", requireTeamAccess, (req, res, next) => {
  projectController.getProjectDetails(req, res).catch(next);
});

router.patch("/projects/:id", requireTeamAccess, (req, res, next) => {
  projectController.updateProject(req, res).catch(next);
});

router.delete("/projects/:id", requireTeamAccess, (req, res, next) => {
  projectController.deleteProject(req, res).catch(next);
});

// Shorts Routes (Scoped to Team)
router.post("/shorts-projects", requireTeamAccess, validateBody(createShortsProjectSchema), (req, res, next) => {
  shortsController.createShortsProject(req, res).catch(next);
});

router.get("/shorts-projects/:id", requireTeamAccess, (req, res, next) => {
  shortsController.getShortsProject(req, res).catch(next);
});

router.get("/shorts-projects", requireTeamAccess, (req, res, next) => {
  shortsController.listShortsProjects(req, res).catch(next);
});

router.delete("/shorts-projects/:id", requireTeamAccess, (req, res, next) => {
  shortsController.deleteShortsProject(req, res).catch(next);
});

router.get("/shorts-clips/:id", requireTeamAccess, (req, res, next) => {
  shortsController.getShortsClip(req, res).catch(next);
});

export default router;
