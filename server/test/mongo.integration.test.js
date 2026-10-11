// Runs the repository contract against a REAL MongoDB. It is skipped unless TEST_MONGO_URI is set:
//   docker run -d -p 27017:27017 mongo:7
//   TEST_MONGO_URI=mongodb://127.0.0.1:27017/taskboard_test npm run test:integration
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connect, createMongoRepos } from '../src/db/mongo.js';
import { DuplicateError } from '../src/errors.js';
import { Task, User } from '../src/db/models.js';

const uri = process.env.TEST_MONGO_URI;
const opts = { skip: uri ? false : 'set TEST_MONGO_URI to run the MongoDB integration tests' };
let repos;

before(async () => {
  if (!uri) return;
  await connect(uri);
  await Promise.all([User.init(), Task.init()]); // make sure the unique and compound indexes exist
  await Promise.all([User.deleteMany({}), Task.deleteMany({})]);
  repos = createMongoRepos();
});
after(async () => {
  if (!uri) return;
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('users: create, find by email (any case) and by id, reject duplicates', opts, async () => {
  const u = await repos.users.create({ email: 'Ana@Example.com', passwordHash: 'x', name: 'Ana' });
  assert.equal(u.email, 'ana@example.com');
  assert.equal((await repos.users.findByEmail('ANA@example.com')).id, u.id);
  assert.equal((await repos.users.findById(u.id)).email, 'ana@example.com');
  assert.equal(await repos.users.findById('not-an-object-id'), null);
  await assert.rejects(repos.users.create({ email: 'ana@example.com', passwordHash: 'y' }), DuplicateError);
});

test('tasks: owner isolation on list, update and remove', opts, async () => {
  const ana = (await repos.users.create({ email: 'a2@example.com', passwordHash: 'x' })).id;
  const bob = (await repos.users.create({ email: 'b2@example.com', passwordHash: 'x' })).id;
  const t = await repos.tasks.create(ana, { title: 'private' });
  assert.equal((await repos.tasks.list(bob)).length, 0);
  assert.equal(await repos.tasks.update(bob, t.id, { title: 'hacked' }), null);
  assert.equal(await repos.tasks.remove(bob, t.id), false);
  assert.equal((await repos.tasks.list(ana))[0].title, 'private');
  assert.equal((await repos.tasks.update(ana, t.id, { status: 'done' })).status, 'done');
  assert.equal(await repos.tasks.remove(ana, t.id), true);
  assert.equal(await repos.tasks.remove(ana, 'bad-id'), false);
});

test('tasks: search text is escaped, so regex characters are matched literally', opts, async () => {
  const id = (await repos.users.create({ email: 'c2@example.com', passwordHash: 'x' })).id;
  await repos.tasks.create(id, { title: 'abc' });
  await repos.tasks.create(id, { title: 'a.c (draft)' });
  assert.deepEqual((await repos.tasks.list(id, { search: 'a.c' })).map((t) => t.title), ['a.c (draft)']);
  assert.equal((await repos.tasks.list(id, { search: '(' })).length, 1); // would throw if used as a regex
  assert.equal((await repos.tasks.list(id, { search: '.*' })).length, 0);
});

test('tasks: newest first, status filter, and the schema defaults apply', opts, async () => {
  const id = (await repos.users.create({ email: 'd2@example.com', passwordHash: 'x' })).id;
  const first = await repos.tasks.create(id, { title: 'first' });
  await new Promise((r) => setTimeout(r, 10));
  await repos.tasks.create(id, { title: 'second', status: 'done' });
  const all = await repos.tasks.list(id);
  assert.deepEqual(all.map((t) => t.title), ['second', 'first']);
  assert.equal(first.status, 'todo');
  assert.equal(first.priority, 'medium');
  assert.deepEqual((await repos.tasks.list(id, { status: 'done' })).map((t) => t.title), ['second']);
});

test('the full HTTP API works end to end on MongoDB', opts, async () => {
  const app = createApp({ repos, jwtSecret: 'integration-test-secret-123' });
  const reg = await request(app).post('/api/auth/register').send({ email: 'e2e@example.com', password: 'correct horse' });
  assert.equal(reg.status, 201);
  const h = { Authorization: `Bearer ${reg.body.token}` };
  const created = await request(app).post('/api/tasks').set(h).send({ title: 'from http', priority: 'high' });
  assert.equal(created.status, 201);
  assert.equal((await request(app).patch(`/api/tasks/${created.body.id}`).set(h).send({ status: 'doing' })).body.status, 'doing');
  assert.equal((await request(app).get('/api/tasks?search=HTTP').set(h)).body.length, 1);
  assert.equal((await request(app).delete(`/api/tasks/${created.body.id}`).set(h)).status, 204);
  assert.equal((await request(app).post('/api/auth/register').send({ email: 'E2E@example.com', password: 'correct horse' })).status, 409);
});
