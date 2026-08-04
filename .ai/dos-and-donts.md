# Coding Standards: Do's and Don'ts

## DO's
- **DO** write unit tests in `*.test.ts` alongside the feature file.
- **DO** pull all AI service URLs, API keys, and model identifiers (`LEMONADE_API_URL`, `LEMONADE_API_KEY`, `LLM_MODEL`, `TTS_MODEL`, `TTS_API_URL`, `IMAGEGEN_MODEL`) dynamically from `config` / environment variables (`src/config/env.ts`).
- **DO** ensure all Prisma/SQL migrations and database schema updates are executed safely so that existing database data is preserved without loss.

## DON'Ts
- **DON'T** introduce new npm dependencies without explicit user confirmation.
- **DON'T** store secrets or hardcode configuration in code — always pull from environment variables (`config` in `src/config/env.ts`). Never hardcode values for `LEMONADE_API_URL`, `LEMONADE_API_KEY`, `LLM_MODEL`, `TTS_MODEL`, `TTS_API_URL`, or `IMAGEGEN_MODEL`.
- **DON'T** run destructive database migration or sync commands (such as `npx prisma db push --force-reset` or table drops) that result in data loss.