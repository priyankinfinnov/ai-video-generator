import { config } from "../src/config/env";
import { startServer, server } from "../src/server";
import { prisma } from "../src/config/db";

async function runLiveVerification() {
  console.log("Starting End-to-End Live API & Auth Verification...");

  const port = config.PORT || 6001;
  startServer(port);

  // Allow server a brief moment to start
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const baseUrl = `http://127.0.0.1:${port}`;
  const testEmail = `test_runner_${Date.now()}@example.com`;
  const testPassword = "MySecurePassword123!";

  // Pre-cleanup any test accounts
  await prisma.user.updateMany({ where: { id: { gt: 1 } }, data: { teamId: null } });
  await prisma.team.deleteMany({ where: { id: { gt: 1 } } });
  await prisma.user.deleteMany({ where: { id: { gt: 1 } } });

  try {
    // 1. Check Swagger OpenAPI endpoint
    console.log("1. Testing GET /api/docs.json...");
    const swaggerRes = await fetch(`${baseUrl}/api/docs.json`);
    const swaggerData = (await swaggerRes.json()) as { openapi?: string; info?: { title: string } };
    console.log("Swagger response status:", swaggerRes.status, "Title:", swaggerData.info?.title);
    if (swaggerRes.status !== 200 || !swaggerData.openapi) {
      throw new Error("Swagger endpoint failed");
    }

    // 2. Sign up new user
    console.log("2. Testing POST /api/auth/signup...");
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
        name: "Test Runner",
        phoneNumber: "+1234567890",
      }),
    });
    const signupData = (await signupRes.json()) as {
      user: { id: number; email: string; isVerified: boolean; teamId: number };
      team: { id: number; name: string };
      verificationToken: string;
    };
    console.log("Signup status:", signupRes.status, "User ID:", signupData.user?.id, "Team ID:", signupData.team?.id);
    if (signupRes.status !== 201 || !signupData.verificationToken) {
      throw new Error("Signup failed: " + JSON.stringify(signupData));
    }

    // 3. Attempt login before verification (should be rejected with 403)
    console.log("3. Testing POST /api/auth/login before verification (expect 403)...");
    const prematureLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
      }),
    });
    console.log("Premature login status:", prematureLoginRes.status);
    if (prematureLoginRes.status !== 403) {
      throw new Error("Expected 403 for unverified user login");
    }

    // 4. Verify email using the token
    console.log("4. Testing GET /api/auth/verify?token=...");
    const verifyRes = await fetch(`${baseUrl}/api/auth/verify?token=${signupData.verificationToken}`);
    const verifyData = (await verifyRes.json()) as { user?: { isVerified?: boolean } };
    console.log("Verify status:", verifyRes.status, "isVerified:", verifyData.user?.isVerified);
    if (verifyRes.status !== 200 || !verifyData.user?.isVerified) {
      throw new Error("Email verification failed");
    }

    // 5. Login after verification (should succeed with 1-month JWT token)
    console.log("5. Testing POST /api/auth/login after verification...");
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
      }),
    });
    const loginData = (await loginRes.json()) as { token: string; user: { id: number; email: string; teamId: number } };
    console.log("Login status:", loginRes.status, "Token exists:", !!loginData.token);
    if (loginRes.status !== 200 || !loginData.token) {
      throw new Error("Login failed");
    }

    const authToken = loginData.token;

    // 6. Test GET /api/auth/me (authenticated)
    console.log("6. Testing GET /api/auth/me with Bearer token...");
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const meData = (await meRes.json()) as { user: { id: number; email: string; teamId: number } };
    console.log("Me status:", meRes.status, "User Email:", meData.user?.email);
    if (meRes.status !== 200 || meData.user?.email !== testEmail) {
      throw new Error("GET /api/auth/me failed");
    }

    const userTeamId = signupData.team.id;

    // 7. Test Multi-Tenancy Enforcement (Expect 400 when teamId missing, 403 when cross-tenant)
    console.log("7. Testing Multi-Tenancy Enforcement on /api/teams/current...");
    const missingTeamRes = await fetch(`${baseUrl}/api/teams/current`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    console.log("Missing teamId status:", missingTeamRes.status);
    if (missingTeamRes.status !== 400) {
      throw new Error("Expected 400 when teamId is omitted");
    }

    const forbiddenTeamRes = await fetch(`${baseUrl}/api/teams/current?teamId=99999`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    console.log("Cross-tenant teamId status:", forbiddenTeamRes.status);
    if (forbiddenTeamRes.status !== 403) {
      throw new Error("Expected 403 when accessing unauthorized team");
    }

    // 8. Test GET /api/teams/current with valid teamId
    console.log("8. Testing GET /api/teams/current?teamId=...");
    const teamRes = await fetch(`${baseUrl}/api/teams/current?teamId=${userTeamId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const teamData = (await teamRes.json()) as { team: { id: number; name: string; adminUserId: number } };
    console.log("Team status:", teamRes.status, "Team Name:", teamData.team?.name);
    if (teamRes.status !== 200 || teamData.team?.adminUserId !== signupData.user.id) {
      throw new Error("GET /api/teams/current failed");
    }

    // 9. Test Centralized Pagination on GET /api/personas
    console.log("9. Testing Centralized Pagination on GET /api/personas?teamId=...&page=1&limit=2...");
    const personasRes = await fetch(`${baseUrl}/api/personas?teamId=${userTeamId}&page=1&limit=2`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const personasData = (await personasRes.json()) as {
      data: unknown[];
      pagination: { page: number; limit: number; totalCount: number; totalPages: number };
    };
    console.log("Personas status:", personasRes.status, "Pagination:", personasData.pagination);
    if (personasRes.status !== 200 || !personasData.pagination) {
      throw new Error("GET /api/personas pagination failed");
    }

    // 10. Test Centralized Pagination on GET /api/projects
    console.log("10. Testing Centralized Pagination on GET /api/projects?teamId=...&page=1&limit=5...");
    const projectsRes = await fetch(`${baseUrl}/api/projects?teamId=${userTeamId}&page=1&limit=5`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const projectsData = (await projectsRes.json()) as {
      data: unknown[];
      pagination: { page: number; limit: number };
    };
    console.log("Projects status:", projectsRes.status, "Pagination:", projectsData.pagination);
    if (projectsRes.status !== 200 || !projectsData.pagination) {
      throw new Error("GET /api/projects pagination failed");
    }

    // 11. Test Persona Lifecycle: Create, PATCH Update, Get, Delete
    console.log("11. Testing POST /api/personas to create test persona...");
    const createPersonaRes = await fetch(`${baseUrl}/api/personas`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        teamId: userTeamId,
        name: "Initial Persona",
        topics: ["AI", "Robotics"],
      }),
    });
    const createdPersona = (await createPersonaRes.json()) as { id: number; name: string; topics: string[] };
    console.log("Create persona status:", createPersonaRes.status, "ID:", createdPersona?.id);
    if (createPersonaRes.status !== 201 || !createdPersona?.id) {
      throw new Error("POST /api/personas failed");
    }

    console.log("12. Testing PATCH /api/personas/:id to update persona...");
    const patchPersonaRes = await fetch(`${baseUrl}/api/personas/${createdPersona.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        teamId: userTeamId,
        name: "Updated Persona Name",
        topics: ["AI", "Robotics", "Autonomous Agents"],
        writingDnaPath: "/test/writing_dna.md",
      }),
    });
    const patchedPersona = (await patchPersonaRes.json()) as { id: number; name: string; topics: string[]; writingDnaPath: string };
    console.log("PATCH persona status:", patchPersonaRes.status, "Patched Name:", patchedPersona?.name);
    if (
      patchPersonaRes.status !== 200 ||
      patchedPersona?.name !== "Updated Persona Name" ||
      patchedPersona?.writingDnaPath !== "/test/writing_dna.md"
    ) {
      throw new Error("PATCH /api/personas/:id failed");
    }

    console.log("13. Testing GET /api/personas/:id to verify updated state...");
    const getPatchedRes = await fetch(`${baseUrl}/api/personas/${createdPersona.id}?teamId=${userTeamId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const getPatchedData = (await getPatchedRes.json()) as { id: number; name: string; writingDnaPath: string };
    console.log("GET patched persona status:", getPatchedRes.status, "Name:", getPatchedData?.name);
    if (getPatchedRes.status !== 200 || getPatchedData?.name !== "Updated Persona Name") {
      throw new Error("GET /api/personas/:id verification failed after PATCH");
    }

    console.log("14. Testing DELETE /api/personas/:id to clean up test persona...");
    const deletePersonaRes = await fetch(`${baseUrl}/api/personas/${createdPersona.id}?teamId=${userTeamId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${authToken}` },
    });
    console.log("Delete persona status:", deletePersonaRes.status);
    if (deletePersonaRes.status !== 200) {
      throw new Error("DELETE /api/personas/:id failed");
    }

    // 15. Clean up test user & team
    console.log("15. Cleaning up test data...");
    if (signupData.user?.id) {
      await prisma.user.update({
        where: { id: signupData.user.id },
        data: { teamId: null },
      });
    }
    if (signupData.team?.id) {
      await prisma.team.delete({ where: { id: signupData.team.id } });
    }
    if (signupData.user?.id) {
      await prisma.user.delete({ where: { id: signupData.user.id } });
    }
    console.log("Cleaned up test user & team.");

    console.log("\n========================================================");
    console.log("🎉 ALL END-TO-END VERIFICATIONS PASSED WITH 100% SUCCESS!");
    console.log("========================================================\n");
  } finally {
    if (server) {
      server.close();
    }
    await prisma.$disconnect();
  }
}

runLiveVerification().catch((err) => {
  console.error("Live verification error:", err);
  process.exit(1);
});
