import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { createMemoryRepos } from '../src/db/memory.js';

const SECRET = 'test-secret-with-enough-length';
const fresh = (opts = {}) => createApp({ repos: createMemoryRepos(), jwtSecret: SECRET, ...opts });

async function signUp(app, email = 'ana@example.com', password = 'correct horse') {
  const res = await request(app).post('/api/auth/register').send({ email, password, name: 'Ana' });
  assert.equal(res.status, 201);
  return res.body.token;
}
const auth = (t) => ({ Authorization: `Bearer ${t}` });

test('register then login returns a token and never the password hash', async () => {
  const app = fresh();
  const reg = await request(app).post('/api/auth/register').send({ email: 'Ana@Example.com', password: 'correct horse' });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.user.email, 'ana@example.com');
  assert.ok(!JSON.stringify(reg.body).includes('passwordHash'));
  const login = await request(app).post('/api/auth/login').send({ email: 'ana@example.com', password: 'correct horse' });
  assert.equal(login.status, 200);
  assert.ok(login.body.token);
});

test('duplicate email gives 409; weak password and bad email give 400', async () => {
  const app = fresh();
  await signUp(app);
  assert.equal((await request(app).post('/api/auth/register').send({ email: 'ana@example.com', password: 'another password' })).status, 409);
  assert.equal((await request(app).post('/api/auth/register').send({ email: 'x@example.com', password: 'short' })).status, 400);
  assert.equal((await request(app).post('/api/auth/register').send({ email: 'not-an-email', password: 'long enough pw' })).status, 400);
});

test('wrong password and unknown email look identical', async () => {
  const app = fresh();
  await signUp(app);
  const wrong = await request(app).post('/api/auth/login').send({ email: 'ana@example.com', password: 'nope nope nope' });
  const unknown = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'nope nope nope' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
});

test('task routes need a valid token', async () => {
  const app = fresh();
  assert.equal((await request(app).get('/api/tasks')).status, 401);
  assert.equal((await request(app).get('/api/tasks').set(auth('garbage'))).status, 401);
  const forged = jwt.sign({ sub: 'someone' }, 'a-different-secret-value', { expiresIn: '1h' });
  assert.equal((await request(app).get('/api/tasks').set(auth(forged))).status, 401);
  const expired = jwt.sign({ sub: 'x' }, SECRET, { expiresIn: -10 });
  assert.equal((await request(app).get('/api/tasks').set(auth(expired))).status, 401);
  const none = jwt.sign({ sub: 'x' }, '', { algorithm: 'none' });
  assert.equal((await request(app).get('/api/tasks').set(auth(none))).status, 401);
});

test('full task lifecycle: create, list, filter, update, delete', async () => {
  const app = fresh();
  const t = await signUp(app);
  const a = await request(app).post('/api/tasks').set(auth(t)).send({ title: 'Write report', priority: 'high' });
  assert.equal(a.status, 201);
  assert.equal(a.body.status, 'todo');
  await request(app).post('/api/tasks').set(auth(t)).send({ title: 'Buy milk' });

  assert.equal((await request(app).get('/api/tasks').set(auth(t))).body.length, 2);
  assert.equal((await request(app).get('/api/tasks?search=report').set(auth(t))).body.length, 1);

  const patched = await request(app).patch(`/api/tasks/${a.body.id}`).set(auth(t)).send({ status: 'done' });
  assert.equal(patched.body.status, 'done');
  assert.equal((await request(app).get('/api/tasks?status=done').set(auth(t))).body.length, 1);

  assert.equal((await request(app).delete(`/api/tasks/${a.body.id}`).set(auth(t))).status, 204);
  assert.equal((await request(app).delete(`/api/tasks/${a.body.id}`).set(auth(t))).status, 404);
});

test('users can never see, change or delete each other\'s tasks', async () => {
  const app = fresh();
  const ana = await signUp(app, 'ana@example.com');
  const bob = await signUp(app, 'bob@example.com');
  const task = (await request(app).post('/api/tasks').set(auth(ana)).send({ title: 'private' })).body;
  assert.equal((await request(app).get('/api/tasks').set(auth(bob))).body.length, 0);
  assert.equal((await request(app).patch(`/api/tasks/${task.id}`).set(auth(bob)).send({ title: 'hacked' })).status, 404);
  assert.equal((await request(app).delete(`/api/tasks/${task.id}`).set(auth(bob))).status, 404);
  assert.equal((await request(app).get('/api/tasks').set(auth(ana))).body[0].title, 'private');
});

test('input validation rejects bad fields, unknown fields and empty updates', async () => {
  const app = fresh();
  const t = await signUp(app);
  const post = (body) => request(app).post('/api/tasks').set(auth(t)).send(body);
  assert.equal((await post({ title: '' })).status, 400);
  assert.equal((await post({ title: 'x'.repeat(121) })).status, 400);
  assert.equal((await post({ title: 'ok', priority: 'urgent' })).status, 400);
  assert.equal((await post({ title: 'ok', owner: 'someone-else' })).status, 400); // cannot set the owner by hand
  const ok = (await post({ title: 'ok' })).body;
  assert.equal((await request(app).patch(`/api/tasks/${ok.id}`).set(auth(t)).send({})).status, 400);
  assert.equal((await request(app).patch(`/api/tasks/${ok.id}`).set(auth(t)).send({ status: 'finished' })).status, 400);
  assert.equal((await request(app).get('/api/tasks?status=weird').set(auth(t))).status, 400);
});

test('malformed JSON and oversized bodies are handled cleanly', async () => {
  const app = fresh();
  const t = await signUp(app);
  const bad = await request(app).post('/api/tasks').set(auth(t)).set('Content-Type', 'application/json').send('{"title": ');
  assert.equal(bad.status, 400);
  const big = await request(app).post('/api/tasks').set(auth(t)).send({ title: 'ok', description: 'x'.repeat(20000) });
  assert.equal(big.status, 413);
});

test('login attempts are rate limited', async () => {
  const app = fresh({ authLimit: 3 });
  let last;
  for (let i = 0; i < 5; i++) last = await request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'whatever pw' });
  assert.equal(last.status, 429);
});

test('refuses to start with a weak signing secret', () => {
  assert.throws(() => createApp({ repos: createMemoryRepos(), jwtSecret: 'short' }));
});

// ---------------------------------------------------------------------------------------------
// Security tests
// ---------------------------------------------------------------------------------------------

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
async function timeLogins(app, email) {
  const times = [];
  for (let i = 0; i < 5; i++) {
    const start = process.hrtime.bigint();
    await request(app).post('/api/auth/login').send({ email, password: 'definitely wrong pw' });
    times.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
  return median(times);
}

test('security: an unknown email takes as long to reject as a wrong password (no timing leak)', async () => {
  const app = fresh({ authLimit: 1000 });
  await signUp(app);
  const known = await timeLogins(app, 'ana@example.com');
  const unknown = await timeLogins(app, 'ghost@example.com');
  // without the dummy bcrypt comparison the unknown case would be ~50x faster; allow generous noise
  assert.ok(unknown > known * 0.4, `unknown email answered in ${unknown.toFixed(1)}ms vs ${known.toFixed(1)}ms`);
});

test('security: passwords beyond bcrypt\'s 72-byte limit are refused instead of silently truncated', async () => {
  const app = fresh();
  const reg = (password, email) => request(app).post('/api/auth/register').send({ email, password });
  assert.equal((await reg('a'.repeat(72), 'a@example.com')).status, 201);
  assert.equal((await reg('a'.repeat(73), 'b@example.com')).status, 400);
  assert.equal((await reg('é'.repeat(37), 'c@example.com')).status, 400); // 74 bytes, only 37 characters
});

test('security: NoSQL-style operator objects are rejected, not passed to the database', async () => {
  const app = fresh();
  const t = await signUp(app);
  const login = await request(app).post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
  assert.equal(login.status, 400);
  assert.equal((await request(app).get('/api/tasks?search[$ne]=x').set(auth(t))).status, 400);
  assert.equal((await request(app).get('/api/tasks?status[$ne]=done').set(auth(t))).status, 400);
  assert.equal((await request(app).post('/api/tasks').set(auth(t)).send({ title: { $gt: '' } })).status, 400);
});

test('security: mass assignment is blocked (owner, id and timestamps cannot be set)', async () => {
  const app = fresh();
  const t = await signUp(app);
  const task = (await request(app).post('/api/tasks').set(auth(t)).send({ title: 'mine' })).body;
  for (const field of [{ owner: 'x' }, { id: 'x' }, { createdAt: '2000-01-01' }, { _id: 'x' }]) {
    assert.equal((await request(app).patch(`/api/tasks/${task.id}`).set(auth(t)).send(field)).status, 400, JSON.stringify(field));
  }
});

test('security: only HS256 tokens signed with the real secret are accepted', async () => {
  const app = fresh();
  const wrongAlg = jwt.sign({ sub: 'x' }, SECRET, { algorithm: 'HS512' });
  assert.equal((await request(app).get('/api/tasks').set(auth(wrongAlg))).status, 401);
  // a correctly signed token for a user that does not exist (deleted account) is useless
  const ghost = jwt.sign({ sub: 'no-such-user' }, SECRET, { expiresIn: '1h' });
  assert.equal((await request(app).get('/api/tasks').set(auth(ghost))).status, 401);
  assert.equal((await request(app).get('/api/tasks').set({ Authorization: 'Basic abc' })).status, 401);
});

test('security: responses carry hardening headers and are never cached', async () => {
  const app = fresh();
  const res = await request(app).get('/api/health');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-powered-by'], undefined);
  assert.ok(res.headers['content-security-policy']);
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('security: the general API rate limit applies to every route', async () => {
  const app = fresh({ apiLimit: 5 });
  let last;
  for (let i = 0; i < 8; i++) last = await request(app).get('/api/health');
  assert.equal(last.status, 429);
});

test('security: unexpected errors return a generic 500 with no stack trace or internals', async () => {
  const repos = createMemoryRepos();
  repos.users.findById = async () => { throw new Error('secret connection string mongodb://admin:hunter2@db'); };
  const app = createApp({ repos, jwtSecret: SECRET });
  const token = jwt.sign({ sub: 'x' }, SECRET, { expiresIn: '1h' });
  const quiet = console.error;
  console.error = () => {};
  const res = await request(app).get('/api/tasks').set(auth(token));
  console.error = quiet;
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { error: 'server_error' });
  assert.ok(!JSON.stringify(res.body + res.text).includes('hunter2'));
});

test('unknown routes return JSON 404 and a malformed task id returns 404, not a crash', async () => {
  const app = fresh();
  const t = await signUp(app);
  assert.equal((await request(app).get('/api/nope')).status, 404);
  assert.equal((await request(app).patch('/api/tasks/not-a-valid-id').set(auth(t)).send({ title: 'x' })).status, 404);
  assert.equal((await request(app).delete('/api/tasks/not-a-valid-id').set(auth(t))).status, 404);
});
