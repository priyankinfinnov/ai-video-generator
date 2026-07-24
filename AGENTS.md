# Project Overview
Brief 2-sentence description of the project and primary stack.

## Fast Verification Commands
Agents MUST run these commands to verify changes before marking a task complete:
- Build: `npm run build`
- Type Check: `npx tsc --noEmit`
- Tests: `npm run test`
- Lint: `npm run lint`

## Quick Rules & Guardrails
- **Language**: TypeScript with `strict: true`. No `any` types allowed.
- **Styling**: Tailwind CSS only — no inline styles or external CSS modules.
- **State**: Use React Query for async state, Zustand for client state.

## Deep Context References
For specific implementation tasks, refer to:
- `.ai/requirements.md` — Feature specs & acceptance criteria
- `.ai/architecture.md` — Folder responsibility & database models
- `.ai/dos-and-donts.md` — Detailed safety rules & architectural patterns