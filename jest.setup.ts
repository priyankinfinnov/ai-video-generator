// Force NODE_ENV to test for all Jest test runs
process.env.NODE_ENV = "test";

import dotenv from "dotenv";
import path from "path";

// Load test environment configuration
dotenv.config({ path: path.resolve(process.cwd(), ".env.test"), override: true });
