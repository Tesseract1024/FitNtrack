/* eslint-disable no-console */
/**
 * Seeds the single ADMIN (owner) account and a default daily check-in
 * template. Safe to run repeatedly: it never overwrites an existing admin
 * password and never duplicates the default template.
 *
 *   npm run prisma:seed
 */
import 'dotenv/config';
import { PrismaClient, Role, UserStatus, QuestionType, CheckinFrequency } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env ${name}`);
  return value;
}

async function seedAdmin(): Promise<void> {
  const email = required('ADMIN_EMAIL');
  const username = required('ADMIN_USERNAME');
  const fullName = process.env.ADMIN_FULL_NAME ?? 'Head Coach';
  const password = required('ADMIN_INITIAL_PASSWORD');

  const existing = await prisma.user.findFirst({ where: { role: Role.ADMIN } });
  if (existing) {
    console.log(`Admin already exists (${existing.email}); skipping.`);
    return;
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const admin = await prisma.user.create({
    data: { email, username, fullName, role: Role.ADMIN, status: UserStatus.ACTIVE, passwordHash },
  });
  console.log(`Created admin ${admin.email} (username: ${admin.username}).`);
  console.log('Change the initial password after first login.');
}

async function seedDefaultCheckin(): Promise<void> {
  const existing = await prisma.checkinTemplate.findFirst({ where: { isDefault: true } });
  if (existing) {
    console.log(`Default check-in template already exists (${existing.name}); skipping.`);
    return;
  }

  await prisma.checkinTemplate.create({
    data: {
      name: 'Daily check-in',
      description: 'Quick daily accountability check-in.',
      frequency: CheckinFrequency.DAILY,
      isDefault: true,
      questions: {
        create: [
          { sortOrder: 1, label: 'Did you complete today\'s workout?', type: QuestionType.BOOLEAN },
          { sortOrder: 2, label: 'Energy level', type: QuestionType.SCALE, isMetric: true },
          { sortOrder: 3, label: 'Sleep quality', type: QuestionType.SCALE, isMetric: true },
          { sortOrder: 4, label: 'Hunger / cravings', type: QuestionType.SCALE, isMetric: true, isRequired: false },
          { sortOrder: 5, label: 'Anything you want your coach to know?', type: QuestionType.TEXT, isRequired: false },
        ],
      },
    },
  });
  console.log('Created default daily check-in template.');
}

async function main(): Promise<void> {
  await seedAdmin();
  await seedDefaultCheckin();
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
