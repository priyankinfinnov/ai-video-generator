import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { Agent, setGlobalDispatcher } from "undici";

// Configure undici global dispatcher to disable timeouts for long-running AI inference (TTS, LLM, ImageGen)
setGlobalDispatcher(
  new Agent({
    headersTimeout: 0, // 0 disables header timeout completely for long-running local AI inference
    bodyTimeout: 0,    // 0 disables body timeout completely
    connectTimeout: 0, // 0 disables connect timeout completely
  })
);

// Load environment variables with test isolation support
const currentEnv = process.env.NODE_ENV || "development";
if (currentEnv === "test") {
  const testEnvPath = path.resolve(process.cwd(), ".env.test");
  if (fs.existsSync(testEnvPath)) {
    dotenv.config({ path: testEnvPath, override: true });
  } else {
    dotenv.config({ override: true });
  }
} else {
  dotenv.config();
}

// Fail-Safe Assertion Guard: Ensure test environment NEVER targets development database
if (process.env.NODE_ENV === "test") {
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.includes("/ai_video_generator?") || dbUrl.endsWith("/ai_video_generator")) {
    throw new Error(
      "CRITICAL SAFETY VIOLATION: NODE_ENV is set to 'test', but DATABASE_URL points to the development database ('ai_video_generator'). Aborting execution to prevent development data loss."
    );
  }
}

export interface Config {
  PORT: number;
  WORKER_PORT: number;
  ENABLE_WORKER_HEALTH_SERVER: boolean;
  NODE_ENV: string;
  DATABASE_URL: string;
  LEMONADE_API_URL: string;
  LEMONADE_API_KEY: string;
  LLM_PROVIDER: string;
  LLM_API_URL: string;
  LLM_API_KEY: string;
  LLM_MODEL: string;
  TTS_MODEL: string;
  TTS_API_URL: string;
  IMAGEGEN_MODEL: string;
  IMAGEGEN_SIZE: string;
  IMAGEGEN_ASPECT_RATIO: string;
  IMAGEGEN_QUALITY: string;
  COMFYUI_API_URL: string;
  COMFYUI_FLASHHEAD_API_URL: string;
  ASSET_STORE_DIR: string;
  EXPORT_BASE_DIR: string;
  CRON_INTERVAL: string;
  FFMPEG_PATH: string;
  WHISPER_CLI_PATH: string;
  WHISPER_MODEL_PATH: string;
  WHISPER_MODEL: string;
  UPSCALER_CONTAINER: string;
  PAUSE_LLM_GENERATION: boolean;
  PAUSE_AUDIO_GENERATION: boolean;
  PAUSE_VIDEO_GENERATION: boolean;
  JWT_SECRET: string;
  PASSWORD_PEPPER: string;
  JWT_EXPIRES_IN: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GOOGLE_REDIRECT_URI: string;
  INSTAGRAM_CLIENT_ID: string;
  INSTAGRAM_CLIENT_SECRET: string;
  INSTAGRAM_REDIRECT_URI: string;
  INSTAGRAM_AUTH_TYPE: "facebook" | "instagram";
  FRONTEND_URL: string;
  ENABLE_AUTOMATION_WORKER: boolean;
  AUTOMATION_POLL_INTERVAL_MS: number;
}

const getRequiredEnv = (key: string): string => {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Environment variable ${key} is required but was not provided.`);
  }
  return value;
};

const getEnvFallback = (key: string, fallback: string): string => {
  return process.env[key] || fallback;
};

const getEnvBoolean = (key: string, fallback: boolean = false): boolean => {
  const val = process.env[key];
  if (val === undefined || val === null || val === "") {
    return fallback;
  }
  return val.toLowerCase() === "true" || val === "1";
};

const defaultLlmProvider = getEnvFallback("LLM_PROVIDER", "omniroute");
const defaultLlmApiUrl = getEnvFallback(
  "LLM_API_URL",
  defaultLlmProvider === "omniroute" ? "http://localhost:20128/v1" : getEnvFallback("LEMONADE_API_URL", "http://localhost:13305")
);
const defaultLlmApiKey = getEnvFallback(
  "LLM_API_KEY",
  process.env.OMNIROUTE_API_KEY || getEnvFallback("LEMONADE_API_KEY", "local-dev")
);

export const config: Config = {
  PORT: parseInt(getEnvFallback("PORT", "6001"), 10),
  WORKER_PORT: parseInt(getEnvFallback("WORKER_PORT", "6002"), 10),
  ENABLE_WORKER_HEALTH_SERVER: getEnvBoolean("ENABLE_WORKER_HEALTH_SERVER", true),
  NODE_ENV: getEnvFallback("NODE_ENV", "development"),
  DATABASE_URL: getRequiredEnv("DATABASE_URL"),
  LEMONADE_API_URL: getEnvFallback("LEMONADE_API_URL", "http://localhost:13305"),
  LEMONADE_API_KEY: getEnvFallback("LEMONADE_API_KEY", "local-dev"),
  LLM_PROVIDER: defaultLlmProvider,
  LLM_API_URL: defaultLlmApiUrl,
  LLM_API_KEY: defaultLlmApiKey,
  LLM_MODEL: getEnvFallback("LLM_MODEL", "Qwen3.6-27B-MTP-GGUF-UD-Q4_K_XL-unsloth"),
  TTS_MODEL: getEnvFallback("TTS_MODEL", "s2-pro"),
  TTS_API_URL: getEnvFallback("TTS_API_URL", "http://127.0.0.1:40001"),
  IMAGEGEN_MODEL: getEnvFallback("IMAGEGEN_MODEL", "Flux-2-Klein-9B-GGUF"),
  IMAGEGEN_SIZE: getEnvFallback("IMAGEGEN_SIZE", "1024x576"),
  IMAGEGEN_ASPECT_RATIO: getEnvFallback("IMAGEGEN_ASPECT_RATIO", "16:9"),
  IMAGEGEN_QUALITY: getEnvFallback("IMAGEGEN_QUALITY", "standard"),
  COMFYUI_API_URL: getEnvFallback("COMFYUI_API_URL", "http://127.0.0.1:8188"),
  COMFYUI_FLASHHEAD_API_URL: getEnvFallback("COMFYUI_FLASHHEAD_API_URL", "http://127.0.0.1:8191"),
  ASSET_STORE_DIR: getEnvFallback("ASSET_STORE_DIR", "./storage/assets"),
  EXPORT_BASE_DIR: getEnvFallback("EXPORT_BASE_DIR", "./storage/exports"),
  CRON_INTERVAL: getEnvFallback("CRON_INTERVAL", "* * * * *"),
  FFMPEG_PATH: getEnvFallback("FFMPEG_PATH", "ffmpeg"),
  WHISPER_CLI_PATH: getEnvFallback("WHISPER_CLI_PATH", "whisper-cli"),
  WHISPER_MODEL_PATH: getEnvFallback("WHISPER_MODEL_PATH", "./models/ggml-tiny.bin"),
  // Defaults to Xenova/whisper-small for high-accuracy word-level timestamps and boundary alignment
  WHISPER_MODEL: getEnvFallback("WHISPER_MODEL", "Xenova/whisper-small"),
  UPSCALER_CONTAINER: getEnvFallback("UPSCALER_CONTAINER", "video_upscaler_api"),
  get PAUSE_LLM_GENERATION(): boolean {
    return getEnvBoolean("PAUSE_LLM_GENERATION", false);
  },
  get PAUSE_AUDIO_GENERATION(): boolean {
    return getEnvBoolean("PAUSE_AUDIO_GENERATION", false);
  },
  get PAUSE_VIDEO_GENERATION(): boolean {
    return getEnvBoolean("PAUSE_VIDEO_GENERATION", false);
  },
  JWT_SECRET: getEnvFallback("JWT_SECRET", "ai-video-generator-auth-secret-key-2026"),
  PASSWORD_PEPPER: getEnvFallback("PASSWORD_PEPPER", "ai-video-generator-pepper-secret-2026"),
  JWT_EXPIRES_IN: getEnvFallback("JWT_EXPIRES_IN", "30d"),
  GOOGLE_CLIENT_ID: getEnvFallback("GOOGLE_CLIENT_ID", ""),
  GOOGLE_CLIENT_SECRET: getEnvFallback("GOOGLE_CLIENT_SECRET", ""),
  GOOGLE_REDIRECT_URI: getEnvFallback("GOOGLE_REDIRECT_URI", "http://localhost:6001/api/auth/youtube/callback"),
  INSTAGRAM_CLIENT_ID: getEnvFallback("INSTAGRAM_CLIENT_ID", ""),
  INSTAGRAM_CLIENT_SECRET: getEnvFallback("INSTAGRAM_CLIENT_SECRET", ""),
  INSTAGRAM_REDIRECT_URI: getEnvFallback("INSTAGRAM_REDIRECT_URI", "http://localhost:6001/api/auth/instagram/callback"),
  INSTAGRAM_AUTH_TYPE: (getEnvFallback("INSTAGRAM_AUTH_TYPE", "facebook") as "facebook" | "instagram"),
  FRONTEND_URL: getEnvFallback("FRONTEND_URL", "http://localhost:6003"),
  ENABLE_AUTOMATION_WORKER: getEnvBoolean("ENABLE_AUTOMATION_WORKER", true),
  AUTOMATION_POLL_INTERVAL_MS: parseInt(getEnvFallback("AUTOMATION_POLL_INTERVAL_MS", "300000"), 10), // 5 minutes
};

// Ensure storage directories exist
const absoluteAssetStore = path.resolve(config.ASSET_STORE_DIR);
const absoluteExportBase = path.resolve(config.EXPORT_BASE_DIR);

if (!fs.existsSync(absoluteAssetStore)) {
  fs.mkdirSync(absoluteAssetStore, { recursive: true });
}

if (!fs.existsSync(absoluteExportBase)) {
  fs.mkdirSync(absoluteExportBase, { recursive: true });
}
