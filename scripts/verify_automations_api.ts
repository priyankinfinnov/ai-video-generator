process.env.NODE_ENV = process.env.NODE_ENV || "test";

import { config } from "../src/config/env";
import { startServer, server } from "../src/server";
import { prisma } from "../src/config/db";
import { SocialPlatform, AutomationTarget, UploadType, ScheduleFrequency, UploadStatus } from "@prisma/client";

async function verifyAutomationsApi() {
  console.log("================================================================");
  console.log("🚀 Starting Live Social Automations API Verification Suite (NODE_ENV=test)");
  console.log("================================================================");

  // Safety assertion check to guarantee test database isolation
  if (!config.DATABASE_URL.includes("ai_video_generator_test")) {
    throw new Error(
      "CRITICAL SAFETY VIOLATION: Attempted to run E2E automations verification on a non-test database! Aborting to protect development data."
    );
  }

  const port = config.PORT || 6011;
  startServer(port);

  // Allow server to start
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const baseUrl = `http://127.0.0.1:${port}`;
  const testEmail = `auto_verifier_${Date.now()}@example.com`;
  const testPassword = "AutomationPassword123!";

  try {
    // 1. Setup User and Team
    console.log("1. Setting up verified test user and team...");
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
        name: "Automation Verifier",
      }),
    });
    const signupData = (await signupRes.json()) as any;
    const teamId = signupData.team.id;
    const verificationToken = signupData.verificationToken;

    await fetch(`${baseUrl}/api/auth/verify?token=${verificationToken}`);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    const loginData = (await loginRes.json()) as any;
    const token = loginData.token;
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Team-ID": String(teamId),
    };

    console.log(`   User verified and logged in. Team ID: #${teamId}`);

    // 2. Create Persona
    console.log("2. Creating test persona...");
    const personaRes = await fetch(`${baseUrl}/api/personas`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        teamId,
        name: "Social Bot Persona",
        topics: ["AI", "Tech Reviews", "Automation"],
      }),
    });
    const personaData = (await personaRes.json()) as any;
    const personaId = personaData.id || personaData.persona?.id;
    console.log(`   Persona created: #${personaId}`);

    // 3. Test YouTube & Instagram Auth URL generation
    console.log("3. Testing GET /api/auth/youtube/authorize and instagram authorize...");
    const ytAuthRes = await fetch(
      `${baseUrl}/api/auth/youtube/authorize?personaId=${personaId}&teamId=${teamId}`,
      { headers: authHeaders }
    );
    const ytAuthData = (await ytAuthRes.json()) as any;
    if (ytAuthRes.status !== 200 || !ytAuthData.url) {
      throw new Error("Failed to generate YouTube auth URL: " + JSON.stringify(ytAuthData));
    }
    console.log("   YouTube Auth URL:", ytAuthData.url);

    const igAuthRes = await fetch(
      `${baseUrl}/api/auth/instagram/authorize?personaId=${personaId}&teamId=${teamId}`,
      { headers: authHeaders }
    );
    const igAuthData = (await igAuthRes.json()) as any;
    if (igAuthRes.status !== 200 || !igAuthData.url) {
      throw new Error("Failed to generate Instagram auth URL: " + JSON.stringify(igAuthData));
    }
    console.log("   Instagram Auth URL:", igAuthData.url);

    // 4. Test Persona Social Accounts Listing
    console.log("4. Testing GET /api/personas/:id/social-accounts...");
    const socAccRes = await fetch(`${baseUrl}/api/personas/${personaId}/social-accounts`, {
      headers: authHeaders,
    });
    const socAccData = (await socAccRes.json()) as any;
    if (socAccRes.status !== 200 || !Array.isArray(socAccData.data)) {
      throw new Error("Failed to list persona social accounts: " + JSON.stringify(socAccData));
    }
    console.log(`   Social accounts listed successfully (count: ${socAccData.data.length})`);

    // 5. Test Creating an Automation
    console.log("5. Testing POST /api/automations with randomized time window and cooldown...");
    const autoCreateRes = await fetch(`${baseUrl}/api/automations`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        teamId,
        personaId,
        platform: SocialPlatform.YOUTUBE,
        targetType: AutomationTarget.LONG_FORM_VIDEO,
        uploadType: UploadType.DRAFT,
        frequency: ScheduleFrequency.DAILY,
        timeRangeStart: "14:00",
        timeRangeEnd: "18:00",
        cooldownHours: 24,
      }),
    });
    const autoCreateData = (await autoCreateRes.json()) as any;
    if (autoCreateRes.status !== 201 || !autoCreateData.automation?.id) {
      throw new Error("Failed to create automation: " + JSON.stringify(autoCreateData));
    }
    const automationId = autoCreateData.automation.id;
    console.log(`   Automation created successfully: #${automationId}`);
    console.log(`   Scheduled Post At: ${autoCreateData.automation.scheduledPostAt}`);

    // 6. Test Listing Automations with filter & pagination
    console.log("6. Testing GET /api/automations?personaId=...&platform=YOUTUBE...");
    const autoListRes = await fetch(
      `${baseUrl}/api/automations?personaId=${personaId}&platform=YOUTUBE&page=1&limit=10`,
      { headers: authHeaders }
    );
    const autoListData = (await autoListRes.json()) as any;
    if (autoListRes.status !== 200 || !autoListData.data || autoListData.data.length === 0) {
      throw new Error("Failed to list automations: " + JSON.stringify(autoListData));
    }
    console.log(`   Automations found: ${autoListData.data.length}, total: ${autoListData.pagination?.totalCount}`);

    // 7. Test Getting Automation Details with Cooldown status
    console.log("7. Testing GET /api/automations/:id (with cooldown status evaluation)...");
    const autoGetRes = await fetch(`${baseUrl}/api/automations/${automationId}`, {
      headers: authHeaders,
    });
    const autoGetData = (await autoGetRes.json()) as any;
    if (autoGetRes.status !== 200 || !autoGetData.cooldownStatus) {
      throw new Error("Failed to get automation details: " + JSON.stringify(autoGetData));
    }
    console.log("   Cooldown canPost:", autoGetData.cooldownStatus.canPost);

    // 8. Test Updating Automation
    console.log("8. Testing PATCH /api/automations/:id...");
    const autoUpdateRes = await fetch(`${baseUrl}/api/automations/${automationId}`, {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({
        cooldownHours: 12,
        timeRangeStart: "15:00",
        timeRangeEnd: "19:00",
      }),
    });
    const autoUpdateData = (await autoUpdateRes.json()) as any;
    if (autoUpdateRes.status !== 200 || autoUpdateData.automation.cooldownHours !== 12) {
      throw new Error("Failed to update automation: " + JSON.stringify(autoUpdateData));
    }
    console.log("   Automation updated: cooldownHours = 12, timeRange = 15:00-19:00");

    // 9. Test Triggering Automation
    console.log("9. Testing POST /api/automations/:id/trigger...");
    const autoTriggerRes = await fetch(`${baseUrl}/api/automations/${automationId}/trigger`, {
      method: "POST",
      headers: authHeaders,
    });
    const autoTriggerData = (await autoTriggerRes.json()) as any;
    if (autoTriggerRes.status !== 200) {
      throw new Error("Failed to trigger automation: " + JSON.stringify(autoTriggerData));
    }
    console.log("   Automation trigger response:", autoTriggerData.message);

    // 10. Test VideoProject Social Fields (Patch & Filter)
    console.log("10. Testing VideoProject social fields (creation, patch youtubeStatus, filter)...");
    const projCreateRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        teamId,
        personaId,
        rawInputText: "How AI Video Automations work in 2026",
      }),
    });
    const projCreateData = (await projCreateRes.json()) as any;
    const projectId = projCreateData.project.id;

    // Patch YouTube draft fields
    const mockYtUrl = `https://youtu.be/mock_test_${projectId}`;
    const mockStudioUrl = `https://studio.youtube.com/video/mock_test_${projectId}/edit`;
    const projPatchRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({
        youtubeStatus: UploadStatus.DRAFT_UPLOADED,
        youtubeVideoId: `mock_test_${projectId}`,
        youtubeUrl: mockYtUrl,
        youtubeStudioUrl: mockStudioUrl,
      }),
    });
    const projPatchData = (await projPatchRes.json()) as any;
    if (projPatchRes.status !== 200 || projPatchData.project?.youtubeStatus !== UploadStatus.DRAFT_UPLOADED) {
      throw new Error("Failed to patch project social fields: " + JSON.stringify(projPatchData));
    }
    console.log(`   Project #${projectId} patched: youtubeStatus = DRAFT_UPLOADED, StudioUrl = ${mockStudioUrl}`);

    // Filter projects by youtubeStatus
    const projListRes = await fetch(
      `${baseUrl}/api/projects?youtubeStatus=DRAFT_UPLOADED&sortBy=createdAt&sortOrder=desc`,
      { headers: authHeaders }
    );
    const projListData = (await projListRes.json()) as any;
    if (projListRes.status !== 200 || !projListData.data || projListData.data.length === 0) {
      throw new Error("Failed to filter projects by youtubeStatus: " + JSON.stringify(projListData));
    }
    console.log(`   Projects filtered by youtubeStatus=DRAFT_UPLOADED (count: ${projListData.data.length})`);

    // 11. Test ShortsClip Social Fields (Patch & Filter)
    console.log("11. Testing ShortsClip social fields (patch & filter)...");
    // Create a mock shorts project and clip directly in DB for testing
    const shortsProj = await prisma.shortsProject.create({
      data: {
        teamId,
        videoProjectId: projectId,
      },
    });

    const clip = await prisma.shortsClip.create({
      data: {
        teamId,
        shortsProjectId: shortsProj.id,
        title: "AI Viral Hook",
        shortsTranscript: "This changes everything about AI video creation.",
        segments: [],
      },
    });

    const clipPatchRes = await fetch(`${baseUrl}/api/shorts-clips/${clip.id}`, {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({
        youtubeStatus: UploadStatus.PUBLISHED,
        youtubeUrl: `https://youtube.com/shorts/mock_short_${clip.id}`,
        instagramStatus: UploadStatus.PUBLISHED,
        instagramUrl: `https://www.instagram.com/reel/C_mock_${clip.id}/`,
      }),
    });
    const clipPatchData = (await clipPatchRes.json()) as any;
    if (clipPatchRes.status !== 200 || clipPatchData.shortsClip?.youtubeStatus !== UploadStatus.PUBLISHED) {
      throw new Error("Failed to patch shorts clip social fields: " + JSON.stringify(clipPatchData));
    }
    console.log(`   Shorts Clip #${clip.id} patched: YouTube = PUBLISHED, Instagram = PUBLISHED`);

    // Filter clips by social status
    const clipListRes = await fetch(
      `${baseUrl}/api/shorts-clips?youtubeStatus=PUBLISHED&instagramStatus=PUBLISHED`,
      { headers: authHeaders }
    );
    const clipListData = (await clipListRes.json()) as any;
    if (clipListRes.status !== 200 || !clipListData.data || clipListData.data.length === 0) {
      throw new Error("Failed to filter shorts clips by social status: " + JSON.stringify(clipListData));
    }
    console.log(`   Shorts clips filtered by youtubeStatus & instagramStatus (count: ${clipListData.data.length})`);

    // 12. Test Deleting Automation
    console.log("12. Testing DELETE /api/automations/:id...");
    const autoDeleteRes = await fetch(`${baseUrl}/api/automations/${automationId}`, {
      method: "DELETE",
      headers: authHeaders,
    });
    const autoDeleteData = (await autoDeleteRes.json()) as any;
    if (autoDeleteRes.status !== 200) {
      throw new Error("Failed to delete automation: " + JSON.stringify(autoDeleteData));
    }
    console.log(`   Automation #${automationId} deleted successfully.`);

    // 13. Cleanup
    console.log("13. Cleaning up test data...");
    await prisma.shortsClip.deleteMany({ where: { teamId } });
    await prisma.shortsProject.deleteMany({ where: { teamId } });
    await prisma.videoProject.deleteMany({ where: { teamId } });
    await prisma.persona.deleteMany({ where: { teamId } });
    await prisma.user.updateMany({ where: { teamId }, data: { teamId: null } });
    await prisma.team.deleteMany({ where: { id: teamId } });
    await prisma.user.deleteMany({ where: { email: testEmail } });
    console.log("   Cleaned up test user, team, persona, project, and clip records.");

    console.log("\n================================================================");
    console.log("🎉 ALL SOCIAL AUTOMATIONS API END-TO-END TESTS PASSED (100%!)");
    console.log("================================================================\n");
  } finally {
    if (server) {
      server.close();
    }
    await prisma.$disconnect();
  }
}

verifyAutomationsApi().catch((err) => {
  console.error("Verification failed with error:", err);
  process.exit(1);
});
