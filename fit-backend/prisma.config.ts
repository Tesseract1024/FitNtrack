import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/**
 * Prisma 6.19+ configuration. Replaces the deprecated `package.json#prisma`
 * block (removed in Prisma 7) and keeps `npm run prisma:seed` working.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    seed: 'ts-node -r tsconfig-paths/register prisma/seed.ts',
  },
});
