# Agent Verification Checklist

Before reporting completion to the user, perform these steps sequentially:
1. Run `npx tsc --noEmit` to ensure zero compilation or type errors.
2. Run `npm run lint` and fix any formatting violations.
3. Run `npm run test -- path/to/changed/file.test.ts` to verify unit tests pass.
4. If a database schema change was made, run `npx prisma validate`.