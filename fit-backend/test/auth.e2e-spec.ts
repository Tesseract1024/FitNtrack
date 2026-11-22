/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- supertest bodies are untyped JSON */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

const describeIfDb = process.env.TEST_DATABASE_URL ? describe : describe.skip;

describeIfDb('Auth + username onboarding flow (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  const adminEmail = `e2e-admin-${Date.now()}@test.local`;
  const clientEmail = `e2e-client-${Date.now()}@test.local`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);

    await prisma.user.create({
      data: {
        email: adminEmail,
        username: `e2eadmin${Date.now()}`,
        fullName: 'E2E Admin',
        role: Role.ADMIN,
        status: UserStatus.ACTIVE,
        passwordHash: await argon2.hash('Admin-Pass-1'),
      },
    });
  });

  // Teardown must delete in dependency order. Several relations are intentionally
  // RESTRICT (exercises.created_by_id, workout_programs.created_by_id,
  // invitations.created_by_id): deleting a coach must never cascade away the
  // library they authored. Production never hard-deletes a user - DELETE
  // /admin/clients/:id is a soft delete - so only tests hit this.
  afterAll(async () => {
    const ids = (
      await prisma.user.findMany({
        where: { email: { in: [adminEmail, clientEmail, `dup-${clientEmail}`, `x-${clientEmail}`, `y-${clientEmail}`] } },
        select: { id: true },
      })
    ).map((u) => u.id);

    if (ids.length) {
      await prisma.invitation.deleteMany({
        where: { OR: [{ userId: { in: ids } }, { createdById: { in: ids } }] },
      });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app.close();
  });

  it('admin signs in', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: adminEmail, password: 'Admin-Pass-1' })
      .expect(200);
    expect(res.body.success).toBe(true);
    adminToken = res.body.data.tokens.accessToken;
  });

  it('unknown users cannot sign in', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'nobody@test.local', password: 'whatever1A' })
      .expect(401);
  });

  const stamp = Date.now().toString(36);
  const clientUsername = `e2e${stamp}`;
  const clientPhone = `+91 9${Date.now().toString().slice(-9)}`;
  // Sign-in is rate limited to 10 per minute per IP; this suite stays under it.
  const api = () => request(app.getHttpServer());
  const login = (identifier: string, password: string) =>
    api().post('/api/v1/auth/login').send({ identifier, password });

  let clientId: string;
  it('admin adds a client with a username and gets the default login back', async () => {
    const res = await api()
      .post('/api/v1/admin/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: clientEmail, fullName: 'E2E Client', username: clientUsername.toUpperCase(), phone: clientPhone })
      .expect(201);
    clientId = res.body.data.id;
    expect(res.body.data.status).toBe('ACTIVE');
    expect(res.body.data.usingDefaultPassword).toBe(true);
    expect(res.body.data.login).toEqual({ username: clientUsername, password: `${clientUsername})(713)(` });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|\$argon2/);
  });

  it('refuses a duplicate username and unknown fields', async () => {
    await api()
      .post('/api/v1/admin/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: `dup-${clientEmail}`, fullName: 'Dup', username: clientUsername })
      .expect(409);
    await api()
      .post('/api/v1/admin/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: `x-${clientEmail}`, fullName: 'X', username: `x${stamp}`, sendEmail: false })
      .expect(400);
    await api()
      .post('/api/v1/admin/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: `y-${clientEmail}`, fullName: 'Y', username: '1234567' })
      .expect(400);
  });

  let clientAccess: string;
  let clientRefresh: string;
  it('client signs in with username and username)(713)(', async () => {
    const res = await login(clientUsername, `${clientUsername})(713)(`).expect(200);
    clientAccess = res.body.data.tokens.accessToken;
    clientRefresh = res.body.data.tokens.refreshToken;
    expect(res.body.data.user.role).toBe('CLIENT');
    expect(res.body.data.user.usingDefaultPassword).toBe(true);
    expect(res.body.data.user.usernameType).toBe('CUSTOM');
  });

  it('suggests a strong password on request', async () => {
    const res = await api()
      .get('/api/v1/auth/password/suggestion')
      .set('Authorization', `Bearer ${clientAccess}`)
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.password).toMatch(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{12}$/);
  });

  it('switches the username to the mobile number and signs in with it', async () => {
    await api()
      .patch('/api/v1/auth/username')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ type: 'PHONE', username: 'typed-name' })
      .expect(400);
    const res = await api()
      .patch('/api/v1/auth/username')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ type: 'PHONE' })
      .expect(200);
    const digits = clientPhone.replace(/\D/g, '').slice(-10);
    expect(res.body.data).toMatchObject({ usernameType: 'PHONE', username: digits });
    await login(clientPhone, `${clientUsername})(713)(`).expect(200);
    await login(clientUsername, `${clientUsername})(713)(`).expect(401);
  });

  it('switches the username to the email', async () => {
    await api()
      .patch('/api/v1/auth/username')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ type: 'EMAIL', username: 'custom1' })
      .expect(400);
    const res = await api()
      .patch('/api/v1/auth/username')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ type: 'EMAIL' })
      .expect(200);
    expect(res.body.data).toMatchObject({ usernameType: 'EMAIL', username: clientEmail });
  });

  it('switches back to a custom username, which must be valid and present', async () => {
    await api()
      .patch('/api/v1/auth/username')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ type: 'CUSTOM' })
      .expect(400);
    await api()
      .patch('/api/v1/auth/username')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ type: 'CUSTOM', username: 'a b' })
      .expect(400);
    const res = await api()
      .patch('/api/v1/auth/username')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ type: 'CUSTOM', username: `${clientUsername}x` })
      .expect(200);
    expect(res.body.data).toMatchObject({ usernameType: 'CUSTOM', username: `${clientUsername}x` });
    await login(`${clientUsername}x`, `${clientUsername})(713)(`).expect(200);
  });

  it('client changes the password; the default flag clears and other sessions end', async () => {
    await api()
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ currentPassword: `${clientUsername})(713)(`, newPassword: 'weak' })
      .expect(400);
    await api()
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ currentPassword: `${clientUsername})(713)(`, newPassword: 'Client-Pass-1' })
      .expect(200);
    await login(`${clientUsername}x`, `${clientUsername})(713)(`).expect(401);
    const after = await login(`${clientUsername}x`, 'Client-Pass-1').expect(200);
    expect(after.body.data.user.usingDefaultPassword).toBe(false);
    clientAccess = after.body.data.tokens.accessToken;
    clientRefresh = after.body.data.tokens.refreshToken;
  });

  it('admin reset puts the password back to username)(713)(', async () => {
    const res = await api()
      .post(`/api/v1/admin/clients/${clientId}/reset-password`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    expect(res.body.data).toEqual({ username: `${clientUsername}x`, password: `${clientUsername}x)(713)(` });
    // signed out everywhere
    await api().post('/api/v1/auth/refresh').send({ refreshToken: clientRefresh }).expect(401);
    const back = await login(`${clientUsername}x`, `${clientUsername}x)(713)(`).expect(200);
    expect(back.body.data.user.usingDefaultPassword).toBe(true);
    clientAccess = back.body.data.tokens.accessToken;
    clientRefresh = back.body.data.tokens.refreshToken;
  });

  it('the old invite endpoints are gone', async () => {
    await api().get('/api/v1/auth/invite?token=x').expect(404);
    await api().post('/api/v1/auth/invite/accept').send({ token: 'x', username: 'abc', password: 'Aa123456' }).expect(404);
  });

  it('client cannot reach admin routes', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/clients')
      .set('Authorization', `Bearer ${clientAccess}`)
      .expect(403);
  });

  it('refresh rotates and rejects reuse', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: clientRefresh })
      .expect(200);
    expect(first.body.data.refreshToken).not.toBe(clientRefresh);

    await request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refreshToken: clientRefresh }).expect(401);
  });

  it('admin can log in as the client and is blocked from changing their password', async () => {
    const client = await prisma.user.findUniqueOrThrow({ where: { email: clientEmail } });
    const res = await request(app.getHttpServer())
      .post(`/api/v1/admin/clients/${client.id}/impersonate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const asClient = res.body.data.tokens.accessToken;
    expect(res.body.data.user.impersonatedBy.fullName).toBe('E2E Admin');

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${asClient}`)
      .expect(200);
    expect(me.body.data.id).toBe(client.id);

    await request(app.getHttpServer())
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${asClient}`)
      .send({ currentPassword: `${clientUsername}x)(713)(`, newPassword: 'Other-Pass-2' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/auth/username')
      .set('Authorization', `Bearer ${asClient}`)
      .send({ type: 'EMAIL' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/me/account/delete')
      .set('Authorization', `Bearer ${asClient}`)
      .send({ password: `${clientUsername}x)(713)(` })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/clients')
      .set('Authorization', `Bearer ${asClient}`)
      .expect(403);
  });

  it('client deletes their own account; the coach restores it with history', async () => {
    const before = await prisma.user.findUniqueOrThrow({ where: { email: clientEmail } });
    await api()
      .post('/api/v1/me/account/delete')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ password: 'wrong-password' })
      .expect(400);
    await api()
      .post('/api/v1/me/account/delete')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ password: 'Admin-Pass-1' })
      .expect(403);
    await api()
      .post('/api/v1/me/account/delete')
      .set('Authorization', `Bearer ${clientAccess}`)
      .send({ password: `${clientUsername}x)(713)(` })
      .expect(200);

    const gone = await prisma.user.findUniqueOrThrow({ where: { id: before.id } });
    expect(gone.deletedAt).not.toBeNull();
    expect(gone.username).toBeNull();
    await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${clientAccess}`).expect(401);
    await login(`${clientUsername}x`, `${clientUsername}x)(713)(`).expect(401);

    const back = await api()
      .post('/api/v1/admin/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: clientEmail, fullName: 'E2E Client', username: `${clientUsername}r` })
      .expect(201);
    expect(back.body.data.id).toBe(before.id);
    expect(back.body.data.restored).toBe(true);
    expect(back.body.data.status).toBe('ACTIVE');
  });
});
