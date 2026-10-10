// The Mongoose schemas can be validated without a running database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { Task, User } from '../src/db/models.js';

const owner = new mongoose.Types.ObjectId();

test('a valid task gets sensible defaults', () => {
  const t = new Task({ owner, title: '  Write tests  ' });
  assert.equal(t.validateSync(), undefined);
  assert.equal(t.title, 'Write tests');
  assert.equal(t.status, 'todo');
  assert.equal(t.priority, 'medium');
});

test('invalid tasks are rejected by the schema', () => {
  assert.ok(new Task({ owner }).validateSync().errors.title);
  assert.ok(new Task({ owner, title: 'x', status: 'finished' }).validateSync().errors.status);
  assert.ok(new Task({ title: 'no owner' }).validateSync().errors.owner);
  assert.ok(new Task({ owner, title: 'x'.repeat(121) }).validateSync().errors.title);
});

test('emails are lower-cased and the unique index is declared', () => {
  const u = new User({ email: 'Ana@Example.COM', passwordHash: 'x' });
  assert.equal(u.email, 'ana@example.com');
  assert.ok(User.schema.path('email').options.unique);
  const indexes = Task.schema.indexes().map(([fields]) => Object.keys(fields).join(','));
  assert.ok(indexes.includes('owner,status,createdAt'));
});
