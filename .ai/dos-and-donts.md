# Coding Standards: Do's and Don'ts

## DO's
- **DO** write unit tests in `*.test.ts` alongside the feature file.

## DON'Ts
- **DON'T** introduce new npm dependencies without explicit user confirmation.
- **DON'T** store secrets in code — always pull from process.env with fallback assertions.