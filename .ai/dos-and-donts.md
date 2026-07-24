# Coding Standards: Do's and Don'ts

## DO's
- **DO** write unit tests in `*.test.ts` alongside the feature file.
- **DO** return explicit types from API routes using Zod schemas.
- **DO** handle loading and error states explicitly for all UI components.

## DON'Ts
- **DON'T** introduce new npm dependencies without explicit user confirmation.
- **DON'T** store secrets in code — always pull from process.env with fallback assertions.
- **DON'T** mutate props directly; always use immutable state updates.