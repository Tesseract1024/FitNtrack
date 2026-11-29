#!/usr/bin/env node
/**
 * End-to-end smoke test against a RUNNING server.
 *
 *   1. npm run start:dev      (in one terminal)
 *   2. npm run smoke          (in another)
 *
 * Zero dependencies — uses Node's built-in fetch (Node 20+). It walks the real
 * coaching workflow and asserts the important behaviours, including the
 * template-vs-client-plan invariant.
 *
 * Reads BASE_URL, ADMIN_USERNAME and ADMIN_INITIAL_PASSWORD from .env.
 * Everything it creates is suffixed with a timestamp, and the client it
 * onboards is removed at the end, so it is safe to run repeatedly.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------- env ------

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
function loadEnv() {
  const env = {};
  try {
    for (const line of readFileSync(join(root, '.env'), 'utf8').split('\n')) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  } catch {
    console.error('Could not read .env — copy .env.example to .env first.');
    process.exit(1);
  }
  return env;
}
const env = loadEnv();
const PORT = env.PORT || '4000';
const PREFIX = (env.API_PREFIX || 'api/v1').replace(/^\/|\/$/g, '');
const BASE = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const API = `${BASE}/${PREFIX}`;
const ADMIN_ID = env.ADMIN_USERNAME || 'owner';
const ADMIN_PW = env.ADMIN_INITIAL_PASSWORD;

if (!ADMIN_PW) {
  console.error('ADMIN_INITIAL_PASSWORD is not set in .env');
  process.exit(1);
}

// -------------------------------------------------------------- harness ----

const stamp = Date.now();
let passed = 0;
const failures = [];
const G = '\x1b[32m', R = '\x1b[31m', Y = '\x1b[33m', D = '\x1b[2m', X = '\x1b[0m';

async function step(name, fn) {
  try {
    const result = await fn();
    passed++;
    console.log(`${G}  ok ${X}${name}`);
    return result;
  } catch (err) {
    failures.push({ name, message: err.message });
    console.log(`${R}FAIL ${X}${name}\n     ${R}${err.message}${X}`);
    return undefined;
  }
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function call(method, path, { token, body, expect: expectStatus = [200, 201] } = {}) {
  const res = await fetch(`${path.startsWith('http') ? '' : API}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`${method} ${path} -> ${res.status}, body was not JSON: ${text.slice(0, 200)}`);
  }
  const allowed = Array.isArray(expectStatus) ? expectStatus : [expectStatus];
  if (!allowed.includes(res.status)) {
    throw new Error(
      `${method} ${path} -> expected ${allowed.join('/')}, got ${res.status}: ${json?.message ?? text.slice(0, 200)}`,
    );
  }
  return { status: res.status, body: json, data: json?.data };
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ------------------------------------------------------------------ run ----

console.log(`\n${D}Fit N Track smoke test -> ${API}${X}\n`);

const state = {};

// Everything runs inside this function so an early abort can `return` cleanly.
// Calling process.exit() while a fetch socket is still closing trips a libuv
// assertion on Windows (UV_HANDLE_CLOSING).
await (async () => {

// --- reachability ----------------------------------------------------------
console.log(`${Y}Server${X}`);
const health = await step('health/ready reports the database is up', async () => {
  const res = await fetch(`${BASE}/health/ready`).catch(() => null);
  check(res, `cannot reach ${BASE} — is the server running (npm run start:dev)?`);
  const json = await res.json();
  check(res.status === 200, `health/ready returned ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  // Health goes through the global response interceptor, so the payload is in `data`.
  const payload = json?.data ?? json;
  check(
    payload.status === 'ok' && payload.database === 'up',
    `unexpected health payload: ${JSON.stringify(json)}`,
  );
  if (payload.features) {
    for (const [name, state] of Object.entries(payload.features)) {
      console.log(`${D}       ${name}: ${state}${X}`);
    }
  }
  return payload;
});
if (!health) {
  console.log(`\n${R}Stopping: the server is not reachable or the database is not connected.${X}\n`);
  process.exitCode = 1;
  return;
}

// --- auth ------------------------------------------------------------------
console.log(`\n${Y}Authentication${X}`);
await step('admin can sign in', async () => {
  const { data } = await call('POST', '/auth/login', { body: { identifier: ADMIN_ID, password: ADMIN_PW } });
  check(data?.tokens?.accessToken, 'no access token in response');
  check(data.user.role === 'ADMIN', `expected role ADMIN, got ${data.user.role}`);
  state.adminToken = data.tokens.accessToken;
  state.adminRefresh = data.tokens.refreshToken;
});
if (!state.adminToken) {
  console.log(`\n${R}Stopping: cannot sign in as admin. Did you run "npm run prisma:seed"?${X}\n`);
  process.exitCode = 1;
  return;
}

await step('wrong password is rejected with 401', () =>
  call('POST', '/auth/login', { body: { identifier: ADMIN_ID, password: 'definitely-wrong-1A' }, expect: 401 }),
);

await step('unauthenticated request to an admin route is 401', () =>
  call('GET', '/admin/clients', { expect: 401 }),
);

await step('refresh rotates the token, and the old one stops working', async () => {
  const { data } = await call('POST', '/auth/refresh', { body: { refreshToken: state.adminRefresh } });
  check(data.refreshToken !== state.adminRefresh, 'refresh token was not rotated');
  await call('POST', '/auth/refresh', { body: { refreshToken: state.adminRefresh }, expect: 401 });
  state.adminToken = data.accessToken;
});

// --- exercise library ------------------------------------------------------
console.log(`\n${Y}Exercise library${X}`);
await step('creating an exercise derives the YouTube id and thumbnail from a pasted link', async () => {
  const { data } = await call('POST', '/admin/exercises', {
    token: state.adminToken,
    body: {
      name: `Smoke Squat ${stamp}`,
      muscleGroup: 'QUADS',
      equipment: 'Barbell',
      videoUrl: 'https://youtu.be/ultWZbUMPL8?t=12',
    },
  });
  check(data.youtubeVideoId === 'ultWZbUMPL8', `expected id ultWZbUMPL8, got ${data.youtubeVideoId}`);
  check(data.embedUrl?.includes('ultWZbUMPL8'), 'embedUrl was not built');
  check(data.thumbnailUrl?.includes('ultWZbUMPL8'), 'thumbnailUrl was not built');
  state.exerciseA = data.id;
});

await step('a non-YouTube video link is rejected', () =>
  call('POST', '/admin/exercises', {
    token: state.adminToken,
    body: { name: `Smoke Bad ${stamp}`, videoUrl: 'https://vimeo.com/12345' },
    expect: 400,
  }),
);

await step('second exercise created', async () => {
  const { data } = await call('POST', '/admin/exercises', {
    token: state.adminToken,
    body: { name: `Smoke Bench ${stamp}`, muscleGroup: 'CHEST' },
  });
  state.exerciseB = data.id;
});

// --- program template ------------------------------------------------------
console.log(`\n${Y}Programs${X}`);
await step('template created as kind=TEMPLATE at version 1', async () => {
  const { data } = await call('POST', '/admin/programs', {
    token: state.adminToken,
    body: {
      name: `Smoke Template ${stamp}`,
      goal: 'Strength',
      durationWeeks: 8,
      days: [
        {
          dayNumber: 1,
          name: 'Full body',
          exercises: [{ exerciseId: state.exerciseA, targetSets: 3, targetReps: '8', restSeconds: 90 }],
        },
      ],
    },
  });
  check(data.kind === 'TEMPLATE', `expected TEMPLATE, got ${data.kind}`);
  check(data.version === 1, `expected version 1, got ${data.version}`);
  check(data.clientId === null, 'a template must not have a clientId');
  state.templateId = data.id;
});

await step('a day with no exercises and no rest flag is rejected', () =>
  call('POST', '/admin/programs', {
    token: state.adminToken,
    body: { name: `Smoke Empty ${stamp}`, days: [{ dayNumber: 1, name: 'Nothing', exercises: [] }] },
    expect: 400,
  }),
);

// --- client onboarding -----------------------------------------------------
console.log(`\n${Y}Client onboarding${X}`);
await step('admin onboards a client by email and gets an invite link back', async () => {
  const { data } = await call('POST', '/admin/clients', {
    token: state.adminToken,
    body: { email: `smoke-${stamp}@example.test`, fullName: `Smoke Client ${stamp}`, sendEmail: false },
  });
  check(data.status === 'INVITED', `expected INVITED, got ${data.status}`);
  check(data.invite?.inviteLink?.includes('token='), 'no invite link returned');
  state.clientId = data.id;
  state.inviteToken = new URL(data.invite.inviteLink).searchParams.get('token');
});

await step('an invited client cannot log in before accepting', () =>
  call('POST', '/auth/login', {
    body: { identifier: `smoke-${stamp}@example.test`, password: 'Whatever-1A' },
    expect: [401, 403],
  }),
);

await step('client accepts the invite and is signed in', async () => {
  const { data } = await call('POST', '/auth/invite/accept', {
    body: { token: state.inviteToken, username: `smokeclient${stamp}`, password: 'Client-Pass-1' },
  });
  check(data.user.role === 'CLIENT', `expected CLIENT, got ${data.user.role}`);
  state.clientToken = data.tokens.accessToken;
});

await step('the same invite token cannot be reused', () =>
  call('POST', '/auth/invite/accept', {
    body: { token: state.inviteToken, username: `other${stamp}`, password: 'Client-Pass-2' },
    expect: 400,
  }),
);

await step('a client cannot reach admin routes (403)', () =>
  call('GET', '/admin/clients', { token: state.clientToken, expect: 403 }),
);

// --- assignment ------------------------------------------------------------
console.log(`\n${Y}Assignment (snapshot-on-assign)${X}`);
await step('assigning the template creates a separate CLIENT_PLAN copy', async () => {
  const { data } = await call('POST', `/admin/programs/${state.templateId}/assign`, {
    token: state.adminToken,
    body: { clientId: state.clientId, startDate: today(), trainingWeekdays: [1, 2, 3, 4, 5, 6, 7] },
  });
  check(data.program.id !== state.templateId, 'the assignment points at the template itself, not a copy');
  check(data.program.kind === 'CLIENT_PLAN', `expected CLIENT_PLAN, got ${data.program.kind}`);
  check(data.program.sourceTemplateId === state.templateId, 'sourceTemplateId not set on the copy');
  check(data.program.sourceVersion === 1, `expected sourceVersion 1, got ${data.program.sourceVersion}`);
  state.planId = data.program.id;
});

// --- client training -------------------------------------------------------
console.log(`\n${Y}Client training flow${X}`);
await step("client sees today's workout with targets", async () => {
  const { data } = await call('GET', '/me/workouts/today', { token: state.clientToken });
  check(data.programDay, 'no program day resolved for today');
  check(data.programDay.exercises.length === 1, 'expected 1 exercise in the day');
  check(data.programDay.exercises[0].targetSets === 3, 'target sets did not come through');
});

await step('client starts a session, logs sets and completes it', async () => {
  const started = await call('POST', '/me/sessions', { token: state.clientToken, body: {} });
  state.sessionId = started.data.id;

  const saved = await call('PUT', `/me/sessions/${state.sessionId}/sets`, {
    token: state.clientToken,
    body: {
      sets: [
        { exerciseId: state.exerciseA, setNumber: 1, reps: 8, weightKg: 60, rpe: 7 },
        { exerciseId: state.exerciseA, setNumber: 2, reps: 8, weightKg: 62.5, rpe: 8 },
        { exerciseId: state.exerciseA, setNumber: 3, reps: 6, weightKg: 65, rpe: 9 },
      ],
    },
  });
  check(saved.data.sets.length === 3, `expected 3 sets, got ${saved.data.sets.length}`);

  const done = await call('POST', `/me/sessions/${state.sessionId}/complete`, {
    token: state.clientToken,
    body: { rating: 4, notes: 'smoke test' },
  });
  check(done.data.status === 'COMPLETED', `expected COMPLETED, got ${done.data.status}`);
});

await step('re-logging the same set updates it instead of duplicating', async () => {
  const { data } = await call('PUT', `/me/sessions/${state.sessionId}/sets`, {
    token: state.clientToken,
    body: { sets: [{ exerciseId: state.exerciseA, setNumber: 1, reps: 10, weightKg: 60 }] },
  });
  check(data.sets.length === 3, `expected still 3 sets, got ${data.sets.length}`);
  const first = data.sets.find((s) => s.setNumber === 1 && s.exerciseId === state.exerciseA);
  check(first.reps === 10, `expected reps updated to 10, got ${first.reps}`);
});

await step('exercise history reports a best set with an estimated 1RM', async () => {
  const { data } = await call('GET', `/me/exercises/${state.exerciseA}/history`, { token: state.clientToken });
  check(data.best, 'no best set computed');
  check(data.best.estimated1Rm > 0, 'estimated1Rm not computed');
});

await step('client saves a daily log', async () => {
  const { data } = await call('PUT', '/me/daily-logs', {
    token: state.clientToken,
    body: { weightKg: 81.5, steps: 8200, sleepHours: 7.5, energyLevel: 4, moodLevel: 4 },
  });
  check(data.weightKg === 81.5, `weight came back as ${data.weightKg} (should be a number, not a string)`);
});

await step('client submits the seeded monthly check-in', async () => {
  const due = await call('GET', '/me/checkins/due', { token: state.clientToken });
  check(due.data.length > 0, 'no check-in due — was the seed run?');
  const { template, forDate } = due.data[0];
  const answers = template.questions
    .filter((q) => q.isRequired)
    .map((q) => {
      switch (q.type) {
        case 'BOOLEAN': return { questionId: q.id, valueBool: true };
        case 'SCALE': return { questionId: q.id, valueNumber: 4 };
        case 'NUMBER': return { questionId: q.id, valueNumber: 1 };
        case 'SINGLE_CHOICE': return { questionId: q.id, valueText: q.options[0] };
        default: return { questionId: q.id, valueText: 'Smoke test' };
      }
    });
  const { data } = await call('POST', '/me/checkins', {
    token: state.clientToken,
    body: { templateId: template.id, forDate, answers, clientNotes: 'submitted by smoke test' },
  });
  check(data.answers.length === answers.length, 'not all answers were stored');
  state.submissionId = data.id;
});

// --- the invariant ---------------------------------------------------------
console.log(`\n${Y}Template safety (the Kahunas bug)${X}`);
await step('editing the template does NOT change the assigned client', async () => {
  await call('PUT', `/admin/programs/${state.templateId}/days`, {
    token: state.adminToken,
    body: {
      days: [
        {
          dayNumber: 1,
          name: 'Full body (revised)',
          exercises: [
            { exerciseId: state.exerciseA, targetSets: 5, targetReps: '5' },
            { exerciseId: state.exerciseB, targetSets: 3, targetReps: '10' },
          ],
        },
      ],
    },
  });
  const tpl = await call('GET', `/admin/programs/${state.templateId}`, { token: state.adminToken });
  check(tpl.data.version === 2, `template should be version 2, got ${tpl.data.version}`);

  const mine = await call('GET', '/me/program', { token: state.clientToken });
  check(mine.data.program.days[0].name === 'Full body', `client's day was renamed to "${mine.data.program.days[0].name}"`);
  check(
    mine.data.program.days[0].exercises.length === 1,
    `client's day gained exercises (${mine.data.program.days[0].exercises.length})`,
  );
});

await step('usage flags the client as behind, with a change summary', async () => {
  const { data } = await call('GET', `/admin/programs/${state.templateId}/usage`, { token: state.adminToken });
  const row = data.find((r) => r.client.id === state.clientId);
  check(row, 'client not listed in template usage');
  check(row.isBehind === true, 'client should be flagged as behind');
  check(row.contentDiffers === true, 'content should differ');
});

await step('push-preview returns an exact diff before anything is applied', async () => {
  const { data } = await call('GET', `/admin/programs/${state.templateId}/push-preview/${state.planId}`, {
    token: state.adminToken,
  });
  check(data.hasChanges === true, 'diff reported no changes');
  const day = data.changedDays[0];
  check(day.renamedFrom === 'Full body', 'rename not detected');
  check(day.addedExercises.length === 1, 'added exercise not detected');
  check(day.changedExercises[0].changes.some((c) => c.field === 'sets'), 'set change not detected');
});

await step('pushing applies the update to the client', async () => {
  const { data } = await call('POST', `/admin/programs/${state.templateId}/push`, {
    token: state.adminToken,
    body: { clientIds: [state.clientId] },
  });
  check(data.updated.length === 1, `expected 1 updated, got ${data.updated.length}`);
  const mine = await call('GET', '/me/program', { token: state.clientToken });
  check(mine.data.program.days[0].exercises.length === 2, 'client did not receive the update');
});

await step('pushing again is a no-op (unchanged)', async () => {
  const { data } = await call('POST', `/admin/programs/${state.templateId}/push`, {
    token: state.adminToken,
    body: { clientIds: [state.clientId] },
  });
  check(data.unchanged.length === 1 && data.updated.length === 0, 'second push was not a no-op');
});

await step('a tailored plan is not silently overwritten by a push', async () => {
  await call('PUT', `/admin/programs/${state.planId}/days`, {
    token: state.adminToken,
    body: {
      days: [
        {
          dayNumber: 1,
          name: 'Full body (knee-friendly)',
          exercises: [{ exerciseId: state.exerciseB, targetSets: 3, targetReps: '12' }],
        },
      ],
    },
  });
  const blocked = await call('POST', `/admin/programs/${state.templateId}/push`, {
    token: state.adminToken,
    body: { clientIds: [state.clientId] },
  });
  check(blocked.data.blocked.length === 1, 'tailored plan was not protected');
  check(blocked.data.updated.length === 0, 'tailored plan was overwritten anyway');

  const forced = await call('POST', `/admin/programs/${state.templateId}/push`, {
    token: state.adminToken,
    body: { clientIds: [state.clientId], acknowledgeOverwrite: true },
  });
  check(forced.data.updated.length === 1, 'explicit overwrite did not apply');
});

// --- admin oversight -------------------------------------------------------
console.log(`\n${Y}Admin oversight${X}`);
await step('dashboard overview reflects the activity', async () => {
  const { data } = await call('GET', '/admin/dashboard/overview', { token: state.adminToken });
  const row = data.roster.find((r) => r.id === state.clientId);
  check(row, 'client missing from the roster');
  check(row.checkedInToday === true, 'checkedInToday should be true');
  check(row.checkedInThisPeriod === true, 'checkedInThisPeriod should be true');
  check(row.loggedToday === true, 'loggedToday should be true');
  check(row.workoutsThisWeek >= 1, 'workoutsThisWeek should be at least 1');
  check(data.today.workoutsCompleted >= 1, 'today.workoutsCompleted should be at least 1');
});

await step('activity feed lists what the client did', async () => {
  const { data } = await call('GET', '/admin/dashboard/activity?limit=20', { token: state.adminToken });
  check(data.some((e) => e.type === 'workout_completed'), 'no workout in the feed');
  check(data.some((e) => e.type === 'checkin_submitted'), 'no check-in in the feed');
});

await step('per-client dashboard computes adherence and streak', async () => {
  const { data } = await call('GET', `/admin/dashboard/clients/${state.clientId}`, { token: state.adminToken });
  check(data.program, 'no active program reported');
  check(data.last30Days.workouts.completed >= 1, 'completed workouts not counted');
  check(data.streakDays >= 1, 'streak not counted');
});

await step('coach reviews the check-in and replies', async () => {
  const queue = await call('GET', '/admin/checkins/submissions?unreviewed=true', { token: state.adminToken });
  check(queue.data.some((s) => s.id === state.submissionId), 'submission not in the review queue');
  const { data } = await call('POST', `/admin/checkins/submissions/${state.submissionId}/review`, {
    token: state.adminToken,
    body: { coachReply: 'Nice work this week.' },
  });
  check(data.reviewedAt, 'reviewedAt not set');
});

// --- admin training on the client side -------------------------------------
console.log(`\n${Y}Admin using the client side of the app${X}`);
await step('admin can log their own training through /me (no second account)', async () => {
  const log = await call('PUT', '/me/daily-logs', {
    token: state.adminToken,
    body: { weightKg: 77.7, steps: 5000, sleepHours: 7 },
  });
  check(log.data.weightKg === 77.7, 'admin daily log not saved');

  const mine = await call('GET', '/me/profile', { token: state.adminToken });
  check(mine.data.id !== state.clientId, 'admin /me returned someone else');

  // ...and the coach's own entries must not pollute the client roster
  const overview = await call('GET', '/admin/dashboard/overview', { token: state.adminToken });
  check(
    !overview.data.roster.some((r) => r.id === mine.data.id),
    'the admin appears in their own client roster',
  );
});

await step("admin's own check-ins stay out of the review queue", async () => {
  const due = await call('GET', '/me/checkins/due', { token: state.adminToken });
  if (due.data.length === 0) return; // no default template assigned; nothing to prove
  const { template, forDate } = due.data[0];
  const answers = template.questions
    .filter((q) => q.isRequired)
    .map((q) => {
      switch (q.type) {
        case 'BOOLEAN': return { questionId: q.id, valueBool: true };
        case 'SCALE': return { questionId: q.id, valueNumber: 3 };
        case 'NUMBER': return { questionId: q.id, valueNumber: 1 };
        case 'SINGLE_CHOICE': return { questionId: q.id, valueText: q.options[0] };
        default: return { questionId: q.id, valueText: 'coach training' };
      }
    });
  const submitted = await call('POST', '/me/checkins', {
    token: state.adminToken,
    body: { templateId: template.id, forDate, answers },
  });
  const queue = await call('GET', '/admin/checkins/submissions?unreviewed=true', { token: state.adminToken });
  check(
    !queue.data.some((s) => s.id === submitted.data.id),
    "the coach's own check-in showed up in the client review queue",
  );
});

// --- impersonation ---------------------------------------------------------
console.log(`\n${Y}Login as client${X}`);
await step('admin can act as the client, and that session cannot escalate', async () => {
  const { data } = await call('POST', `/admin/clients/${state.clientId}/impersonate`, { token: state.adminToken });
  const asClient = data.tokens.accessToken;
  check(data.user.impersonatedBy, 'impersonatedBy missing from the response');

  const me = await call('GET', '/auth/me', { token: asClient });
  check(me.data.id === state.clientId, 'session is not acting as the client');
  check(me.data.impersonatedBy, '/auth/me does not report impersonation');

  await call('GET', '/admin/clients', { token: asClient, expect: 403 });
  await call('POST', '/auth/password/change', {
    token: asClient,
    body: { currentPassword: 'Client-Pass-1', newPassword: 'Hijacked-Pass-1' },
    expect: 403,
  });
});

// --- cleanup ---------------------------------------------------------------
console.log(`\n${Y}Cleanup${X}`);
await step('smoke-test client removed', () =>
  call('DELETE', `/admin/clients/${state.clientId}`, { token: state.adminToken }),
);
await step('smoke-test template archived', () =>
  call('DELETE', `/admin/programs/${state.templateId}`, { token: state.adminToken }),
);

// ---------------------------------------------------------------- report ---

const total = passed + failures.length;
console.log(`\n${'-'.repeat(60)}`);
if (failures.length === 0) {
  console.log(`${G}All ${total} checks passed.${X}`);
  console.log(`${D}The backend is working end to end: auth, onboarding, programs,
template safety, training, check-ins, dashboard and impersonation.${X}\n`);
  process.exitCode = 0;
  return;
}
console.log(`${R}${failures.length} of ${total} checks failed:${X}`);
for (const f of failures) console.log(`${R}  - ${f.name}${X}\n    ${f.message}`);
console.log(`\n${D}Leftover smoke-test data may remain; search for "${stamp}" in the admin lists.${X}\n`);
process.exitCode = 1;

})();
