import { defineConfig } from 'drizzle-kit';

// used by `npm run db:generate`, which runs drizzle-kit generate and then rewrites the
// sql for aurora dsql with dsql-lint. the generated migrations in ./drizzle are committed
export default defineConfig({
  dialect: 'postgresql',
  schema: './stateless/src/db/schema.ts',
  out: './drizzle',
});
