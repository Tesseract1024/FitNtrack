// Checks that the real backend returns what the website expects.
// Usage (backend running):  node scripts/check-api.mjs <username> <password>
// Reads API_URL from the environment or .env.local. Nothing is written or changed except one login session, which is logged out at the end.
import { readFileSync, existsSync } from 'node:fs';

let API = process.env.API_URL;
if (!API && existsSync('.env.local')) API = readFileSync('.env.local', 'utf8').match(/^API_URL=(.+)$/m)?.[1]?.trim();
API = (API ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
const [identifier, password] = process.argv.slice(2);
if (!identifier || !password) { console.error('Usage: node scripts/check-api.mjs <username> <password>'); process.exit(2); }

let token, refresh, fails = 0;
const call = async (method, path, body) => {
  const r = await fetch(`${API}/${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const has = (obj, keys) => keys.filter((k) => !(obj && typeof obj === 'object' && k in obj));
function report(name, problems, note = '') {
  if (problems.length) { fails++; console.log(`FAIL  ${name}: ${problems.join('; ')}`); } else console.log(`ok    ${name}${note ? '  ' + note : ''}`);
}
async function check(name, path, keys = [], opts = {}) {
  const { status, json } = await call('GET', path);
  if (opts.allow?.includes(status)) return report(name, [], `(status ${status}, allowed)`), null;
  if (status !== 200 || !json?.success) return report(name, [`status ${status}: ${json?.message ?? 'no body'}`]), null;
  let d = json.data;
  if (Array.isArray(d)) { if (!d.length) { report(name, [], '(empty, shape not checked)'); return d; } d = d[0]; }
  report(name, has(d, keys));
  return json.data;
}

const login = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier, password }) }).then((r) => r.json()).catch(() => null);
if (!login?.success) { console.error(`Cannot sign in to ${API}: ${login?.message ?? 'no response. Is the backend running?'}`); process.exit(1); }
token = login.data.tokens.accessToken; refresh = login.data.tokens.refreshToken;
console.log(`Connected to ${API} as ${login.data.user.fullName} (${login.data.user.role})\n`);

await check('auth/me', 'auth/me', ['id', 'fullName', 'role', 'timezone']);
const ov = await check('dashboard overview', 'admin/dashboard/overview', ['date', 'clients', 'today', 'week', 'reviewQueue', 'needsAttention', 'roster']);
if (ov) report('overview.roster rows', ov.roster[0] ? has(ov.roster[0], ['id', 'fullName', 'programName', 'lastActivityAt', 'checkedInToday', 'loggedToday', 'workoutsThisWeek', 'unreviewedCheckins', 'daysSinceActivity']) : [], ov.roster[0] ? '' : '(no active clients yet)');
await check('dashboard activity', 'admin/dashboard/activity?limit=5', ['type', 'at', 'client', 'summary']);
const clients = await check('clients list', 'admin/clients?pageSize=5', ['id', 'email', 'fullName', 'status', 'timezone', 'profile']);
const first = Array.isArray(clients) ? clients.find((c) => c.status === 'ACTIVE') ?? clients[0] : null;
if (first) {
  const id = first.id;
  const co = await check('client overview', `admin/dashboard/clients/${id}`, ['client', 'program', 'last30Days', 'streakDays', 'weight', 'unreviewedCheckins', 'photoCount', 'recentSessions', 'pinnedNotes']);
  if (co) report('client overview.last30Days', has(co.last30Days, ['workouts', 'checkins', 'dailyLogs', 'avgSteps', 'avgSleepHours']));
  await check('client notes', `admin/clients/${id}/notes`, ['id', 'body', 'isPinned']);
  await check('client program', `admin/clients/${id}/program`, ['id', 'startDate', 'trainingWeekdays', 'program']);
  await check('client sessions', `admin/clients/${id}/sessions`, ['id', 'title', 'scheduledDate', 'status', 'sets']);
  await check('client weight', `admin/clients/${id}/progress/weight`, ['points']);
  await check('client metrics', `admin/clients/${id}/progress/metrics`, ['questionId', 'label', 'points']);
  await check('client daily logs', `admin/clients/${id}/daily-logs`, ['id', 'logDate', 'weightKg', 'steps']);
  await check('client measurements', `admin/clients/${id}/measurements`, ['id', 'measuredAt']);
  await check('client photos', `admin/clients/${id}/photos`, ['id', 'takenAt', 'pose', 'url'], { allow: [503] });
} else console.log('skip  per-client checks (no clients yet: invite one first)');

const ex = await check('exercises', 'admin/exercises?pageSize=5', ['id', 'name', 'muscleGroup', 'videoUrl', 'thumbnailUrl', 'tags', 'archivedAt']);
const progs = await check('programs', 'admin/programs?pageSize=5', ['id', 'name', 'version', 'kind', '_count', 'updatedAt']);
if (Array.isArray(progs) && progs[0]) {
  const p = await check('program detail', `admin/programs/${progs[0].id}`, ['id', 'name', 'kind', 'version', 'days', 'sourceTemplate', 'client']);
  if (p?.days?.[0]?.exercises?.[0]) report('program day exercise', has(p.days[0].exercises[0], ['exerciseId', 'targetSets', 'targetReps', 'targetWeightKg', 'exercise']));
  await check('template usage', `admin/programs/${progs[0].id}/usage`, ['assignmentId', 'client', 'plan', 'isBehind', 'contentDiffers', 'pendingChanges']);
}
const tpls = await check('check-in forms', 'admin/checkins/templates', ['id', 'name', 'frequency', 'isDefault', 'questions', '_count']);
if (Array.isArray(tpls) && tpls[0]?.questions?.[0]) report('form question', has(tpls[0].questions[0], ['id', 'label', 'type', 'options', 'unit', 'isRequired', 'isMetric']));
const subs = await check('submissions', 'admin/checkins/submissions?pageSize=5', ['id', 'forDate', 'submittedAt', 'template', 'client', 'answers']);
if (Array.isArray(subs) && subs[0]) await check('submission detail', `admin/checkins/submissions/${subs[0].id}`, ['id', 'answers', 'photoUrls']);
await check('assignments', 'admin/assignments', ['id', 'status', 'startDate', 'program', 'client']);

await call('POST', 'auth/logout', { refreshToken: refresh });
console.log(fails ? `\n${fails} check(s) failed. Send me this output and I will fix the website.` : '\nAll checks passed. The website matches your backend.');
process.exit(fails ? 1 : 0);
