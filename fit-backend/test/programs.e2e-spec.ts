import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ProgramKind, Role, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

const describeIfDb = process.env.TEST_DATABASE_URL ? describe : describe.skip;

/**
 * The guarantee this suite exists to protect:
 *
 *   Editing a library template must NEVER change what a client who was already
 *   assigned it is training. Propagation happens only when the coach pushes,
 *   and a push must not silently discard per-client tailoring.
 */
describeIfDb('Program templates vs client plans (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let squatId: string;
  let benchId: string;
  let templateId: string;
  let clientId: string;
  let planId: string;

  const stamp = Date.now();
  const adminEmail = `e2e-prog-admin-${stamp}@test.local`;
  const clientEmail = `e2e-prog-client-${stamp}@test.local`;

  const api = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);

    const passwordHash = await argon2.hash('Admin-Pass-1');
    await prisma.user.create({
      data: {
        email: adminEmail,
        username: `e2eprogadmin${stamp}`,
        fullName: 'Program Admin',
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
        passwordHash,
      },
    });
    const client = await prisma.user.create({
      data: {
        email: clientEmail,
        username: `e2eprogclient${stamp}`,
        fullName: 'Program Client',
        role: Role.CLIENT,
        status: UserStatus.ACTIVE,
        passwordHash,
      },
    });
    clientId = client.id;

    const login = await api()
      .post('/api/v1/auth/login')
      .send({ identifier: adminEmail, password: 'Admin-Pass-1' })
      .expect(200);
    token = login.body.data.tokens.accessToken;

    for (const name of ['E2E Squat', 'E2E Bench']) {
      const res = await api()
        .post('/api/v1/admin/exercises')
        .set(auth())
        .send({ name: `${name} ${stamp}`, muscleGroup: 'QUADS' })
        .expect(201);
      if (name.includes('Squat')) squatId = res.body.data.id;
      else benchId = res.body.data.id;
    }
  });

  // Teardown must delete in dependency order. Several relations are intentionally
  // RESTRICT (exercises.created_by_id, workout_programs.created_by_id,
  // invitations.created_by_id): deleting a coach must never cascade away the
  // library they authored. Production never hard-deletes a user - DELETE
  // /admin/clients/:id is a soft delete - so only tests hit this.
  afterAll(async () => {
    const ids = (
      await prisma.user.findMany({
        where: { email: { in: [adminEmail, clientEmail] } },
        select: { id: true },
      })
    ).map((u) => u.id);

    if (ids.length) {
      // sessions/set_logs first: set_logs reference exercises with RESTRICT
      await prisma.workoutSession.deleteMany({ where: { clientId: { in: ids } } });
      await prisma.programAssignment.deleteMany({
        where: { OR: [{ clientId: { in: ids } }, { assignedById: { in: ids } }] },
      });
      // programs cascade to days -> day_exercises, which also reference exercises
      await prisma.workoutProgram.deleteMany({ where: { createdById: { in: ids } } });
      await prisma.exercise.deleteMany({ where: { createdById: { in: ids } } });
      await prisma.invitation.deleteMany({
        where: { OR: [{ userId: { in: ids } }, { createdById: { in: ids } }] },
      });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app.close();
  });

  it('creates a library template (kind TEMPLATE, version 1)', async () => {
    const res = await api()
      .post('/api/v1/admin/programs')
      .set(auth())
      .send({
        name: `Template ${stamp}`,
        days: [
          {
            dayNumber: 1,
            name: 'Lower',
            exercises: [{ exerciseId: squatId, targetSets: 3, targetReps: '8' }],
          },
        ],
      })
      .expect(201);

    expect(res.body.data.kind).toBe(ProgramKind.TEMPLATE);
    expect(res.body.data.version).toBe(1);
    expect(res.body.data.clientId).toBeNull();
    templateId = res.body.data.id;
  });

  it('assigning the template snapshots it into a separate client plan', async () => {
    const res = await api()
      .post(`/api/v1/admin/programs/${templateId}/assign`)
      .set(auth())
      .send({ clientId, startDate: '2026-11-16', trainingWeekdays: [1, 3, 5] })
      .expect(201);

    planId = res.body.data.program.id;
    expect(planId).not.toBe(templateId);
    expect(res.body.data.program.kind).toBe(ProgramKind.CLIENT_PLAN);
    expect(res.body.data.program.sourceTemplateId).toBe(templateId);
    expect(res.body.data.program.sourceVersion).toBe(1);

    const plan = await prisma.workoutProgram.findUniqueOrThrow({
      where: { id: planId },
      include: { days: { include: { exercises: true } } },
    });
    expect(plan.clientId).toBe(clientId);
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].exercises).toHaveLength(1);
    // The copy owns its own rows
    expect(plan.days[0].id).not.toBe('');
  });

  it('THE INVARIANT: editing the template does not change the assigned client', async () => {
    const before = await api().get('/api/v1/admin/clients/' + clientId + '/program').set(auth()).expect(200);
    const beforeExercises = before.body.data.program.days[0].exercises.length;

    await api()
      .put(`/api/v1/admin/programs/${templateId}/days`)
      .set(auth())
      .send({
        days: [
          {
            dayNumber: 1,
            name: 'Lower (revised)',
            exercises: [
              { exerciseId: squatId, targetSets: 5, targetReps: '5' },
              { exerciseId: benchId, targetSets: 3, targetReps: '10' },
            ],
          },
        ],
      })
      .expect(200);

    const template = await prisma.workoutProgram.findUniqueOrThrow({ where: { id: templateId } });
    expect(template.version).toBe(2);

    // The client still sees exactly what they were given
    const after = await api().get('/api/v1/admin/clients/' + clientId + '/program').set(auth()).expect(200);
    expect(after.body.data.program.days[0].name).toBe('Lower');
    expect(after.body.data.program.days[0].exercises).toHaveLength(beforeExercises);
    expect(after.body.data.program.days[0].exercises[0].targetSets).toBe(3);
  });

  it('usage reports the client as behind, with a change summary', async () => {
    const res = await api().get(`/api/v1/admin/programs/${templateId}/usage`).set(auth()).expect(200);
    const row = res.body.data.find((r: { client: { id: string } }) => r.client.id === clientId);

    expect(row.isBehind).toBe(true);
    expect(row.contentDiffers).toBe(true);
    expect(row.sourceVersion).toBe(1);
    expect(row.plan.locallyEditedAt).toBeNull();
    expect(row.pendingChanges).toContain('day');
  });

  it('push-preview shows the exact diff before anything changes', async () => {
    const res = await api()
      .get(`/api/v1/admin/programs/${templateId}/push-preview/${planId}`)
      .set(auth())
      .expect(200);

    expect(res.body.data.hasChanges).toBe(true);
    const day = res.body.data.changedDays[0];
    expect(day.renamedFrom).toBe('Lower');
    expect(day.addedExercises).toHaveLength(1);
    expect(day.changedExercises[0].changes).toEqual(
      expect.arrayContaining([{ field: 'sets', from: 3, to: 5 }]),
    );
  });

  it('pushing updates the client and clears the drift', async () => {
    const res = await api()
      .post(`/api/v1/admin/programs/${templateId}/push`)
      .set(auth())
      .send({ clientIds: [clientId] })
      .expect(200);

    expect(res.body.data.updated).toHaveLength(1);
    expect(res.body.data.blocked).toHaveLength(0);

    const plan = await prisma.workoutProgram.findUniqueOrThrow({
      where: { id: planId },
      include: { days: { include: { exercises: true } } },
    });
    expect(plan.sourceVersion).toBe(2);
    expect(plan.locallyEditedAt).toBeNull();
    expect(plan.days[0].name).toBe('Lower (revised)');
    expect(plan.days[0].exercises).toHaveLength(2);
  });

  it('pushing again is a no-op reported as unchanged', async () => {
    const res = await api()
      .post(`/api/v1/admin/programs/${templateId}/push`)
      .set(auth())
      .send({ clientIds: [clientId] })
      .expect(200);

    expect(res.body.data.updated).toHaveLength(0);
    expect(res.body.data.unchanged).toHaveLength(1);
  });

  it('tailoring a client plan does not touch the template', async () => {
    await api()
      .put(`/api/v1/admin/programs/${planId}/days`)
      .set(auth())
      .send({
        days: [
          {
            dayNumber: 1,
            name: 'Lower (knee-friendly)',
            exercises: [{ exerciseId: benchId, targetSets: 3, targetReps: '12' }],
          },
        ],
      })
      .expect(200);

    const template = await prisma.workoutProgram.findUniqueOrThrow({
      where: { id: templateId },
      include: { days: true },
    });
    expect(template.version).toBe(2); // unchanged by a client-plan edit
    expect(template.days[0].name).toBe('Lower (revised)');

    const plan = await prisma.workoutProgram.findUniqueOrThrow({ where: { id: planId } });
    expect(plan.locallyEditedAt).not.toBeNull();
  });

  it('a push will not silently overwrite coach tailoring', async () => {
    const blockedRes = await api()
      .post(`/api/v1/admin/programs/${templateId}/push`)
      .set(auth())
      .send({ clientIds: [clientId] })
      .expect(200);

    expect(blockedRes.body.data.updated).toHaveLength(0);
    expect(blockedRes.body.data.blocked).toHaveLength(1);
    expect(blockedRes.body.data.blocked[0].reason).toContain('acknowledgeOverwrite');

    // still tailored
    const stillTailored = await prisma.workoutProgram.findUniqueOrThrow({
      where: { id: planId },
      include: { days: true },
    });
    expect(stillTailored.days[0].name).toBe('Lower (knee-friendly)');

    // explicit override applies it
    const forced = await api()
      .post(`/api/v1/admin/programs/${templateId}/push`)
      .set(auth())
      .send({ clientIds: [clientId], acknowledgeOverwrite: true })
      .expect(200);

    expect(forced.body.data.updated).toHaveLength(1);
    const overwritten = await prisma.workoutProgram.findUniqueOrThrow({
      where: { id: planId },
      include: { days: true },
    });
    expect(overwritten.days[0].name).toBe('Lower (revised)');
    expect(overwritten.locallyEditedAt).toBeNull();
  });

  it('archiving a template leaves the assigned client training normally', async () => {
    await api().delete(`/api/v1/admin/programs/${templateId}`).set(auth()).expect(200);

    const res = await api().get(`/api/v1/admin/clients/${clientId}/program`).set(auth()).expect(200);
    expect(res.body.data.program.days).toHaveLength(1);
    expect(res.body.data.status).toBe('ACTIVE');
  });
});
