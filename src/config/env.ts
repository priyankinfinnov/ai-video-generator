import dotenv from "dotenv";
import fs from "fs";
import path from "path";

// Load environment variables
dotenv.config();

export interface Config {
  PORT: number;
  NODE_ENV: string;
  DATABASE_URL: string;
  LEMONADE_API_URL: string;
  LEMONADE_API_KEY: string;
  ASSET_STORE_DIR: string;
  EXPORT_BASE_DIR: string;
  CRON_INTERVAL: string;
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

export const config: Config = {
  PORT: parseInt(getEnvFallback("PORT", "3000"), 10),
  NODE_ENV: getEnvFallback("NODE_ENV", "development"),
  DATABASE_URL: getRequiredEnv("DATABASE_URL"),
  LEMONADE_API_URL: getRequiredEnv("LEMONADE_API_URL"),
  LEMONADE_API_KEY: getEnvFallback("LEMONADE_API_KEY", "local-dev"),
  ASSET_STORE_DIR: getEnvFallback("ASSET_STORE_DIR", "./storage/assets"),
  EXPORT_BASE_DIR: getEnvFallback("EXPORT_BASE_DIR", "./storage/exports"),
  CRON_INTERVAL: getEnvFallback("CRON_INTERVAL", "* * * * *"),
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
