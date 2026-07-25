import { PrismaClient } from "@prisma/client";

// Instantiate PrismaClient
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
});

// Graceful shutdown helper
export async function disconnectDb(): Promise<void> {
  await prisma.$disconnect();
}
