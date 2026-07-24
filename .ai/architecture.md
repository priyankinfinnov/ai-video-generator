# Architecture & Directory Map

## Directory Responsibilities
- `src/app/(dashboard)/` -> Next.js App Router UI pages.
- `src/features/[feature-name]/` -> Feature-based encapsulation (components, hooks, api calls).
- `src/lib/` -> Shared utilities and SDK initializations (Prisma, Supabase).

## Data Flow
Frontend -> Next.js Server Action -> Service Layer (`src/services/`) -> Prisma ORM -> PostgreSQL.