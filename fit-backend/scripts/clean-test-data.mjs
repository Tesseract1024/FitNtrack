#!/usr/bin/env node
/**
 * Removes rows left behind by interrupted e2e or smoke runs.
 *
 *   npm run clean:test-data            # show what would be deleted
 *   npm run clean:test-data -- --yes   # actually delete
 *
 * Only touches rows matching the fixed naming patterns the test suites use:
 *   users      e2e-*@test.local, smoke-*@example.test
 *   exercises  "E2E ...", "Smoke ..."
 *   programs   "Template <timestamp>", "Smoke Template ..."
 *
 * Deletion order matters: exercises.created_by_id, workout_programs.created_by_id
 * and invitations.created_by_id are intentionally RESTRICT, so a coach can never
 * be deleted out from under the library they authored.
 */
import { PrismaClient } from '@prisma/client';

const apply = process.argv.includes('--yes');
const prisma = new PrismaClient();

const userWhere = {
  OR: [{ email: { endsWith: '@test.local' } }, { email: { endsWith: '@example.test' } }],
};
const exerciseWhere = { OR: [{ name: { startsWith: 'E2E ' } }, { name: { startsWith: 'Smoke ' } }] };
const programWhere = {
  OR: [{ name: { startsWith: 'Template ' } }, { name: { startsWith: 'Smoke Template' } }],
};

async function main() {
  const users = await prisma.user.findMany({ where: userWhere, select: { id: true, email: true, role: true } });
  const ids = users.map((u) => u.id);
  const exercises = await prisma.exercise.count({ where: exerciseWhere });
  const programs = await prisma.workoutProgram.count({ where: programWhere });

  console.log(`\nTest rows found:`);
  console.log(`  users     : ${users.length}${users.length ? ` (${users.map((u) => u.role).join(', ')})` : ''}`);
  for (const u of users) console.log(`              ${u.email}`);
  console.log(`  exercises : ${exercises}`);
  console.log(`  programs  : ${programs}`);

  if (users.length + exercises + programs === 0) {
    console.log('\nNothing to clean.\n');
    return;
  }
  if (!apply) {
    console.log('\nDry run. Re-run with --yes to delete these.\n');
    return;
  }

  if (ids.length) {
    await prisma.workoutSession.deleteMany({ where: { clientId: { in: ids } } });
    await prisma.programAssignment.deleteMany({
      where: { OR: [{ clientId: { in: ids } }, { assignedById: { in: ids } }] },
    });
    await prisma.workoutProgram.deleteMany({ where: { createdById: { in: ids } } });
    await prisma.exercise.deleteMany({ where: { createdById: { in: ids } } });
    await prisma.invitation.deleteMany({
      where: { OR: [{ userId: { in: ids } }, { createdById: { in: ids } }] },
    });
  }
  await prisma.workoutProgram.deleteMany({ where: programWhere });
  await prisma.exercise.deleteMany({ where: exerciseWhere });
  const removed = ids.length ? await prisma.user.deleteMany({ where: { id: { in: ids } } }) : { count: 0 };

  console.log(`\nDeleted ${removed.count} test user(s) and their data.\n`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
