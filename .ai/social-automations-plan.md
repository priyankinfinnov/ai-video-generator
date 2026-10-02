# Implementation Plan: Persona Social Media Automations (YouTube & Instagram)

## 1. Executive Summary & Architecture Overview

This plan defines the end-to-end architecture and implementation roadmap for automated publishing of long-form video projects and vertical short clips directly to **YouTube** and **Instagram Reels**, scoped to **Personas** and isolated by **Teams** (`teamId`).

### Key Capabilities & User Specifications
1. **Persona Social Integrations**: Connect and manage authenticated YouTube channels and Instagram Professional accounts per persona via OAuth 2.0 with automatic token renewal.
2. **Randomized Time Range**: Configure a time window (e.g. between `14:00` and `19:00`) within which the automation randomly schedules and posts.
3. **Database-Enforced Cooldown Period**: Configurable `cooldownHours` (e.g. 24 hours). Before posting, the worker verifies the database for the most recent post time for that specific **persona**, **platform** (YouTube/Instagram), and **format** (Long-Form vs Short Clip). If the cooldown period has not elapsed, posting is deferred.
4. **5-Minute Background Polling**: A dedicated `AutomationWorker` running in `src/worker.ts` polls every **5 minutes** (`300,000 ms`), checking cooldowns, schedule windows, and eligible assets.
5. **Decoupled Frontend**: OAuth redirects and UI link to the frontend running at `http://localhost:6003`.
6. **Non-Destructive Database Migration**: Strictly non-destructive schema additions (`npx prisma db push`) with zero risk to existing data in `Users`, `Teams`, `Persona`, `VideoProject`, `VideoPart`, `ShortsProject`, or `ShortsClip`.
7. **Traceable Video Links**: Direct YouTube Studio edit URLs (`https://studio.youtube.com/video/<id>/edit`), YouTube watch links, and Instagram Reel links saved in DB and exposed in REST APIs.

---

## 2. Database Schema Design (`prisma/schema.prisma`)

### A. New Models

#### 1. `PersonaSocialAccount`
Stores official OAuth 2.0 access and persistent refresh tokens linked to a specific persona.
```prisma
model PersonaSocialAccount {
  id              Int            @id @default(autoincrement())
  teamId          Int            @default(1)
  team            Team           @relation(fields: [teamId], references: [id], onDelete: Cascade)
  personaId       Int
  persona         Persona        @relation(fields: [personaId], references: [id], onDelete: Cascade)
  platform        SocialPlatform // YOUTUBE, INSTAGRAM
  accountId       String         // YouTube Channel ID or Instagram Business User ID
  accountName     String?        // Channel Name or Instagram Handle (@...)
  accountPicture  String?        // Channel avatar / profile picture
  accessToken     String         @db.Text
  refreshToken    String?        @db.Text // Critical for offline token renewal
  tokenExpiresAt  DateTime?
  scope           String?
  metadata        Json?          // Extra provider metadata (e.g. subscriber count, raw token response)
  createdAt       DateTime       @default(now())
  updatedAt       DateTime       @updatedAt

  @@unique([personaId, platform])
  @@map("PersonaSocialAccounts")
}

enum SocialPlatform {
  YOUTUBE
  INSTAGRAM
}
```

#### 2. `Automation`
Stores the configuration, randomized time range, and cooldown settings.
```prisma
model Automation {
  id              Int               @id @default(autoincrement())
  teamId          Int               @default(1)
  team            Team              @relation(fields: [teamId], references: [id], onDelete: Cascade)
  personaId       Int
  persona         Persona           @relation(fields: [personaId], references: [id], onDelete: Cascade)
  platform        SocialPlatform    // YOUTUBE, INSTAGRAM
  targetType      AutomationTarget  // LONG_FORM_VIDEO, SHORTS_CLIP
  uploadType      UploadType        // DRAFT, ACTUAL_POST
  frequency       ScheduleFrequency // IMMEDIATE, DAILY, EVERY_X_HOURS, WEEKLY
  
  // Time Preference Range (for randomized posting within window)
  timeRangeStart  String?           // e.g. "14:00" (HH:mm) - Start of daily posting window
  timeRangeEnd    String?           // e.g. "19:00" (HH:mm) - End of daily posting window
  scheduledPostAt DateTime?         // Specific randomized timestamp generated within the time range for the current posting cycle

  // Cooldown Protection
  cooldownHours   Int               @default(24) // Minimum elapsed hours required since previous post for this persona + platform + format

  intervalHours   Int?              // If frequency is EVERY_X_HOURS
  daysOfWeek      Int[]             // e.g. [1, 3, 5] for Mon, Wed, Fri if WEEKLY
  isEnabled       Boolean           @default(true)
  customConfig    Json?             // Flexible overrides (custom tags, categoryId, title prefix, caption suffix)
  lastRunAt       DateTime?
  nextRunAt       DateTime?
  createdAt       DateTime          @default(now())
  updatedAt       DateTime          @updatedAt

  @@map("Automations")
}

enum AutomationTarget {
  LONG_FORM_VIDEO
  SHORTS_CLIP
}

enum UploadType {
  DRAFT       // Uploads as private/draft for creator review in YouTube Studio
  ACTUAL_POST // Uploads and publishes live directly
}

enum ScheduleFrequency {
  IMMEDIATE     // Triggers as soon as a project/clip reaches status COMPLETED (subject to cooldown)
  DAILY         // Triggers once a day at randomized time within timeRangeStart and timeRangeEnd
  EVERY_X_HOURS // Triggers every N hours (subject to cooldown)
  WEEKLY        // Triggers on specific days of the week within time range
}

#### 3. `AutomationRun`
Stores real-time execution attempts, status logs, error tracebacks, and target media links.
```prisma
model AutomationRun {
  id               Int                 @id @default(autoincrement())
  teamId           Int                 @default(1)
  team             Team                @relation(fields: [teamId], references: [id], onDelete: Cascade)
  automationId     Int
  automation       Automation          @relation(fields: [automationId], references: [id], onDelete: Cascade)
  personaId        Int
  persona          Persona             @relation(fields: [personaId], references: [id], onDelete: Cascade)
  platform         SocialPlatform
  targetType       AutomationTarget
  uploadType       UploadType          @default(DRAFT)
  videoProjectId   Int?
  videoProject     VideoProject?       @relation(fields: [videoProjectId], references: [id], onDelete: SetNull)
  shortsClipId     Int?
  shortsClip       ShortsClip?         @relation(fields: [shortsClipId], references: [id], onDelete: SetNull)
  status           AutomationRunStatus @default(IN_PROGRESS)
  startedAt        DateTime            @default(now())
  completedAt      DateTime?
  title            String?
  postUrl          String?
  mediaId          String?
  errorMessage     String?             @db.Text
  isManualTrigger  Boolean             @default(false)
  createdAt        DateTime            @default(now())
  updatedAt        DateTime            @updatedAt

  @@index([teamId, startedAt])
  @@index([automationId, startedAt])
  @@map("AutomationRuns")
}

enum AutomationRunStatus {
  IN_PROGRESS
  SUCCESS
  FAILED
  SKIPPED_NO_ASSETS
  SKIPPED_COOLDOWN
  SKIPPED_QUOTA
}
```


### B. Additions to Existing Models (Strictly Non-Destructive)

#### 1. Additions to `VideoProject`
```prisma
enum UploadStatus {
  NOT_UPLOADED
  QUEUED
  UPLOADING
  DRAFT_UPLOADED
  PUBLISHED
  FAILED
}

// Inside model VideoProject:
  youtubeStatus       UploadStatus?   @default(NOT_UPLOADED)
  youtubeVideoId      String?
  youtubeUrl          String?         // Public watch URL: https://youtu.be/<id>
  youtubeStudioUrl    String?         // Direct studio edit URL: https://studio.youtube.com/video/<id>/edit
  youtubeUploadedAt   DateTime?
  youtubeErrorMessage String?         @db.Text
```

#### 2. Additions to `ShortsClip`
```prisma
// Inside model ShortsClip:
  youtubeStatus       UploadStatus?   @default(NOT_UPLOADED)
  youtubeVideoId      String?
  youtubeUrl          String?         // https://youtube.com/shorts/<id>
  youtubeUploadedAt   DateTime?
  youtubeErrorMessage String?         @db.Text

  instagramStatus       UploadStatus?   @default(NOT_UPLOADED)
  instagramMediaId      String?
  instagramUrl          String?         // Public reel URL: https://www.instagram.com/reel/<shortcode>/
  instagramUploadedAt   DateTime?
  instagramErrorMessage String?         @db.Text
```

---

## 3. Cooldown & Randomized Time Window Logic

### A. Cooldown Check Engine
When an automation is evaluated, before initiating any upload:
1. **Identify the Scope**:
   * Persona ID: `automation.personaId`
   * Platform: `automation.platform` (`YOUTUBE` or `INSTAGRAM`)
   * Format: `automation.targetType` (`LONG_FORM_VIDEO` or `SHORTS_CLIP`)
2. **Query Latest Post Timestamp**:
   * If `targetType === LONG_FORM_VIDEO` and `platform === YOUTUBE`:
     Query `VideoProject` for most recent `youtubeUploadedAt`.
   * If `targetType === SHORTS_CLIP` and `platform === YOUTUBE`:
     Query `ShortsClip` for most recent `youtubeUploadedAt`.
   * If `targetType === SHORTS_CLIP` and `platform === INSTAGRAM`:
     Query `ShortsClip` for most recent `instagramUploadedAt`.
3. **Evaluate Cooldown**:
   * Calculate elapsed hours: `hoursSinceLastPost = (Date.now() - latest.uploadedAt.getTime()) / (1000 * 60 * 60)`
   * If `hoursSinceLastPost < automation.cooldownHours`:
     * Defer upload and log remaining cooldown duration.

### B. Randomized Time Window Engine
1. For an automation with `timeRangeStart` (e.g. `"14:00"`) and `timeRangeEnd` (e.g. `"19:00"`):
   * Select a random minute within that window for the cycle.
   * Set `scheduledPostAt` for that day/cycle.
2. In the 5-minute cron:
   * When `now >= scheduledPostAt` and the database cooldown check passes, trigger the upload.
   * Upon completion, calculate the next cycle's randomized `scheduledPostAt`.

---

## 4. Configuration & Environment Variables

```bash
# ==========================================
# Social Media & Automation Integrations
# ==========================================

# YouTube API (Google Cloud Console OAuth 2.0 Client)
GOOGLE_CLIENT_ID="your-google-client-id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your-google-client-secret"
GOOGLE_REDIRECT_URI="http://localhost:6001/api/auth/youtube/callback"

# Instagram Graph API (Meta for Developers App)
INSTAGRAM_CLIENT_ID="your-meta-app-id"
INSTAGRAM_CLIENT_SECRET="your-meta-app-secret"
INSTAGRAM_REDIRECT_URI="http://localhost:6001/api/auth/instagram/callback"

# Frontend Redirection after OAuth (Port 6003)
FRONTEND_URL="http://localhost:6003"

# Automation Worker Settings (5-minute polling)
ENABLE_AUTOMATION_WORKER="true"
AUTOMATION_POLL_INTERVAL_MS="300000"
```

---

## 5. Non-Destructive Migration Plan (Zero Data Risk)

1. All new fields on `VideoProject` and `ShortsClip` are optional (`?`) with `@default(NOT_UPLOADED)`.
2. New models `PersonaSocialAccount` and `Automation` are purely additive.
3. Executing `npx prisma validate && npx prisma db push` modifies schema strictly additively without resetting tables or dropping any data.

---

## 6. Direct On-Demand Upload Endpoints (Bypassing Automation & Cron)

In addition to scheduled worker automations and one-click automation rules (`POST /api/automations/:id/trigger`), direct on-demand upload endpoints allow triggering uploads for specific completed projects or clips immediately:

1. **Long-Form Video Direct Upload (`POST /api/projects/:id/upload`)**:
   - Directly uploads a completed 1440p project master to YouTube as a Studio Draft (`DRAFT`) or live post (`ACTUAL_POST`).
   - Accepts optional overrides: `uploadType`, `customTitle`, `titlePrefix`, and `customTags`.
2. **Shorts Clip Direct Upload (`POST /api/shorts-clips/:id/upload`)**:
   - Directly uploads an individual completed vertical 9:16 short clip to YouTube Shorts (`YOUTUBE`) or Instagram Reels (`INSTAGRAM`).
   - Accepts optional overrides: `uploadType`, `customTitle`, `customCaption`, and `customTags`.

