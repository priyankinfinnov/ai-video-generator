process.env.NODE_ENV = process.env.NODE_ENV || "test";

import { config } from "../src/config/env";
import { startServer, server } from "../src/server";
import { prisma } from "../src/config/db";

async function runLiveVerification() {
  console.log("Starting End-to-End Live API & Auth Verification (NODE_ENV=test)...");

  // Safety assertion check to guarantee test database isolation
  if (!config.DATABASE_URL.includes("ai_video_generator_test")) {
    throw new Error(
      "CRITICAL SAFETY VIOLATION: Attempted to run E2E verification on a non-test database! Aborting to protect development data."
    );
  }

  const port = config.PORT || 6011;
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

    console.log("14. Testing GET APIs for VideoParts, VideoPartAssets, ScriptIterationLogs, and ShortsClips...");
    // Create test project and resources
    const liveProject = await prisma.videoProject.create({
      data: {
        teamId: userTeamId,
        personaId: createdPersona.id,
        rawInputText: "Live Test Project",
        status: "PENDING",
      },
    });

    const livePart = await prisma.videoPart.create({
      data: {
        teamId: userTeamId,
        projectId: liveProject.id,
        personaId: createdPersona.id,
        sequenceNumber: 1,
        partText: "Live test chapter part 1 text",
      },
    });

    const liveAsset = await prisma.videoPartAsset.create({
      data: {
        teamId: userTeamId,
        projectId: liveProject.id,
        videoPartId: livePart.id,
        assetType: "IMAGE",
        prompt: "A beautiful cinematic digital render",
      },
    });

    const liveLog = await prisma.scriptIterationLog.create({
      data: {
        teamId: userTeamId,
        projectId: liveProject.id,
        attemptNumber: 1,
        scriptText: "Live test script iteration 1 text",
        verdict: "PASS",
        score: 92,
      },
    });

    const liveShortsProject = await prisma.shortsProject.create({
      data: {
        teamId: userTeamId,
        videoProjectId: liveProject.id,
        status: "COMPLETED",
      },
    });

    const liveClip = await prisma.shortsClip.create({
      data: {
        teamId: userTeamId,
        shortsProjectId: liveShortsProject.id,
        title: "Live Viral Short Clip",
        shortsTranscript: "Transcript snippet for short clip",
        segments: [{ start_time: 0, end_time: 15, segment_transcript: "Transcript snippet for short clip" }],
        status: "COMPLETED",
      },
    });

    // 14a. Test GET /api/video-parts with teamId & videoProjectId
    console.log("14a. Testing GET /api/video-parts?teamId=...&videoProjectId=...");
    const vpRes = await fetch(`${baseUrl}/api/video-parts?teamId=${userTeamId}&videoProjectId=${liveProject.id}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const vpData = (await vpRes.json()) as { data: Array<{ id: number; projectId: number; assets: unknown[] }> };
    console.log("VideoParts list status:", vpRes.status, "Count:", vpData.data?.length);
    if (vpRes.status !== 200 || !Array.isArray(vpData.data) || vpData.data.length === 0 || vpData.data[0]?.id !== livePart.id) {
      throw new Error("GET /api/video-parts failed with filters: " + JSON.stringify(vpData));
    }

    const vpSingleRes = await fetch(`${baseUrl}/api/video-parts/${livePart.id}?teamId=${userTeamId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const vpSingleData = (await vpSingleRes.json()) as { videoPart?: { id: number } };
    if (vpSingleRes.status !== 200 || vpSingleData.videoPart?.id !== livePart.id) {
      throw new Error("GET /api/video-parts/:id failed: " + JSON.stringify(vpSingleData));
    }

    // 14b. Test GET /api/video-part-assets with teamId & videoProjectId
    console.log("14b. Testing GET /api/video-part-assets?teamId=...&videoProjectId=...");
    const vpaRes = await fetch(`${baseUrl}/api/video-part-assets?teamId=${userTeamId}&videoProjectId=${liveProject.id}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const vpaData = (await vpaRes.json()) as { data: Array<{ id: number; projectId: number; videoPartId: number }> };
    console.log("VideoPartAssets list status:", vpaRes.status, "Count:", vpaData.data?.length);
    if (vpaRes.status !== 200 || !Array.isArray(vpaData.data) || vpaData.data.length === 0 || vpaData.data[0]?.id !== liveAsset.id) {
      throw new Error("GET /api/video-part-assets failed with filters: " + JSON.stringify(vpaData));
    }

    const vpaSingleRes = await fetch(`${baseUrl}/api/video-part-assets/${liveAsset.id}?teamId=${userTeamId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const vpaSingleData = (await vpaSingleRes.json()) as { videoPartAsset?: { id: number } };
    if (vpaSingleRes.status !== 200 || vpaSingleData.videoPartAsset?.id !== liveAsset.id) {
      throw new Error("GET /api/video-part-assets/:id failed: " + JSON.stringify(vpaSingleData));
    }

    // 14c. Test GET /api/script-iteration-logs with teamId & videoProjectId
    console.log("14c. Testing GET /api/script-iteration-logs?teamId=...&videoProjectId=...");
    const silRes = await fetch(`${baseUrl}/api/script-iteration-logs?teamId=${userTeamId}&videoProjectId=${liveProject.id}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const silData = (await silRes.json()) as { data: Array<{ id: number; projectId: number; score: number }> };
    console.log("ScriptIterationLogs list status:", silRes.status, "Count:", silData.data?.length);
    if (silRes.status !== 200 || !Array.isArray(silData.data) || silData.data.length === 0 || silData.data[0]?.id !== liveLog.id) {
      throw new Error("GET /api/script-iteration-logs failed with filters: " + JSON.stringify(silData));
    }

    const silSingleRes = await fetch(`${baseUrl}/api/script-iteration-logs/${liveLog.id}?teamId=${userTeamId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const silSingleData = (await silSingleRes.json()) as { scriptIterationLog?: { id: number } };
    if (silSingleRes.status !== 200 || silSingleData.scriptIterationLog?.id !== liveLog.id) {
      throw new Error("GET /api/script-iteration-logs/:id failed: " + JSON.stringify(silSingleData));
    }

    // 14d. Test GET /api/shorts-clips with teamId & videoProjectId
    console.log("14d. Testing GET /api/shorts-clips?teamId=...&videoProjectId=...");
    const scRes = await fetch(`${baseUrl}/api/shorts-clips?teamId=${userTeamId}&videoProjectId=${liveProject.id}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const scData = (await scRes.json()) as { data: Array<{ id: number; title: string }> };
    console.log("ShortsClips list status:", scRes.status, "Count:", scData.data?.length);
    if (scRes.status !== 200 || !Array.isArray(scData.data) || scData.data.length === 0 || scData.data[0]?.id !== liveClip.id) {
      throw new Error("GET /api/shorts-clips failed with filters: " + JSON.stringify(scData));
    }

    const scSingleRes = await fetch(`${baseUrl}/api/shorts-clips/${liveClip.id}?teamId=${userTeamId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const scSingleData = (await scSingleRes.json()) as { shortsClip?: { id: number } };
    if (scSingleRes.status !== 200 || scSingleData.shortsClip?.id !== liveClip.id) {
      throw new Error("GET /api/shorts-clips/:id failed: " + JSON.stringify(scSingleData));
    }

    // Clean up created resources
    await prisma.shortsClip.delete({ where: { id: liveClip.id } });
    await prisma.shortsProject.delete({ where: { id: liveShortsProject.id } });
    await prisma.scriptIterationLog.delete({ where: { id: liveLog.id } });
    await prisma.videoPartAsset.delete({ where: { id: liveAsset.id } });
    await prisma.videoPart.delete({ where: { id: livePart.id } });
    await prisma.videoProject.delete({ where: { id: liveProject.id } });

    console.log("15. Testing DELETE /api/personas/:id to clean up test persona...");
    const deletePersonaRes = await fetch(`${baseUrl}/api/personas/${createdPersona.id}?teamId=${userTeamId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${authToken}` },
    });
    console.log("Delete persona status:", deletePersonaRes.status);
    if (deletePersonaRes.status !== 200) {
      throw new Error("DELETE /api/personas/:id failed");
    }

    // 15. Test Standardized Error Responses Across APIs (400, 401, 403, 404)
    console.log("15. Testing Standardized Error Responses across APIs...");

    // 15a. 400 Bad Request (Validation Error)
    const err400Res = await fetch(`${baseUrl}/api/personas`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        // Missing required 'name' field
        teamId: userTeamId,
      }),
    });
    const err400Data = (await err400Res.json()) as { error: string; message: string; statusCode: number; details?: unknown };
    console.log("400 Error test status:", err400Res.status, "Body:", err400Data);
    if (
      err400Res.status !== 400 ||
      err400Data.statusCode !== 400 ||
      typeof err400Data.error !== "string" ||
      typeof err400Data.message !== "string" ||
      !err400Data.details
    ) {
      throw new Error("Standardized 400 error response structure mismatch: " + JSON.stringify(err400Data));
    }

    // 15b. 401 Unauthorized (Missing Bearer Token)
    const err401Res = await fetch(`${baseUrl}/api/personas?teamId=${userTeamId}`);
    const err401Data = (await err401Res.json()) as { error: string; message: string; statusCode: number };
    console.log("401 Error test status:", err401Res.status, "Body:", err401Data);
    if (
      err401Res.status !== 401 ||
      err401Data.statusCode !== 401 ||
      err401Data.error !== "Unauthorized" ||
      typeof err401Data.message !== "string"
    ) {
      throw new Error("Standardized 401 error response structure mismatch: " + JSON.stringify(err401Data));
    }

    // 15c. 403 Forbidden (Cross-Tenant Access)
    const err403Res = await fetch(`${baseUrl}/api/teams/current?teamId=99999`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const err403Data = (await err403Res.json()) as { error: string; message: string; statusCode: number };
    console.log("403 Error test status:", err403Res.status, "Body:", err403Data);
    if (
      err403Res.status !== 403 ||
      err403Data.statusCode !== 403 ||
      err403Data.error !== "Forbidden" ||
      typeof err403Data.message !== "string"
    ) {
      throw new Error("Standardized 403 error response structure mismatch: " + JSON.stringify(err403Data));
    }

    // 15d. 404 Not Found (Unmatched API Route)
    const err404Res = await fetch(`${baseUrl}/api/non-existent-endpoint-xyz`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const err404Data = (await err404Res.json()) as { error: string; message: string; statusCode: number };
    console.log("404 Error test status:", err404Res.status, "Body:", err404Data);
    if (
      err404Res.status !== 404 ||
      err404Data.statusCode !== 404 ||
      err404Data.error !== "Not Found" ||
      typeof err404Data.message !== "string"
    ) {
      throw new Error("Standardized 404 error response structure mismatch: " + JSON.stringify(err404Data));
    }

    // 16. Test In-Memory Rate Limiting on /api/auth/login
    console.log("16. Testing In-Memory Rate Limiting on POST /api/auth/login...");
    const rateLimitTestIp = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;

    // 1st request - should have limit: 10, remaining: 9
    const rlFirstRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": rateLimitTestIp,
      },
      body: JSON.stringify({ email: "invalid@example.com", password: "wrong" }),
    });

    const rlLimit = rlFirstRes.headers.get("x-ratelimit-limit");
    const rlRemaining = rlFirstRes.headers.get("x-ratelimit-remaining");
    const rlReset = rlFirstRes.headers.get("x-ratelimit-reset");
    console.log("Rate Limit headers (1st req):", { limit: rlLimit, remaining: rlRemaining, reset: rlReset });

    if (rlLimit !== "10" || rlRemaining !== "9" || !rlReset) {
      throw new Error(`Rate limit headers unexpected on 1st request: limit=${rlLimit}, remaining=${rlRemaining}`);
    }

    // Exhaust remaining 9 requests (requests 2 to 10)
    for (let i = 2; i <= 10; i++) {
      await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": rateLimitTestIp,
        },
        body: JSON.stringify({ email: "invalid@example.com", password: "wrong" }),
      });
    }

    // 11th request - should be blocked with 429 Too Many Requests
    const rlBlockedRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": rateLimitTestIp,
      },
      body: JSON.stringify({ email: "invalid@example.com", password: "wrong" }),
    });

    const rlBlockedData = (await rlBlockedRes.json()) as {
      error: string;
      message: string;
      statusCode: number;
      details?: { limit: number; current: number; retryAfterSeconds: number };
    };
    const retryAfter = rlBlockedRes.headers.get("retry-after");

    console.log("11th request (Rate Limited) status:", rlBlockedRes.status, "Retry-After:", retryAfter);
    console.log("11th request body:", rlBlockedData);

    if (
      rlBlockedRes.status !== 429 ||
      rlBlockedData.statusCode !== 429 ||
      rlBlockedData.error !== "Too Many Requests" ||
      rlBlockedData.details?.limit !== 10 ||
      rlBlockedData.details?.current !== 11 ||
      !retryAfter ||
      parseInt(retryAfter, 10) <= 0
    ) {
      throw new Error("Rate limiting failed to properly block or format 429: " + JSON.stringify(rlBlockedData));
    }
    console.log("Rate limiting successfully enforced 429 with standardized response and headers.");

    // 17. Clean up test user & team
    console.log("17. Cleaning up test data...");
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
