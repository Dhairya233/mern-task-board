// In-memory repositories. They follow the same contract as the MongoDB ones (src/db/mongo.js),
// so the whole API can be tested quickly without a database server.
import { randomUUID } from 'node:crypto';
import { DuplicateError } from '../errors.js';

export function createMemoryRepos() {
  const users = new Map();
  const tasks = new Map();

  return {
    users: {
      async create({ email, passwordHash, name }) {
        const key = email.toLowerCase();
        if ([...users.values()].some((u) => u.email === key)) throw new DuplicateError('email taken');
        const user = { id: randomUUID(), email: key, passwordHash, name: name ?? '' };
        users.set(user.id, user);
        return user;
      },
      async findByEmail(email) {
        return [...users.values()].find((u) => u.email === email.toLowerCase()) ?? null;
      },
      async findById(id) {
        return users.get(id) ?? null;
      },
    },
    tasks: {
      async list(ownerId, { status, search } = {}) {
        return [...tasks.values()]
          .filter((t) => t.owner === ownerId)
          .filter((t) => !status || t.status === status)
          .filter((t) => !search || t.title.toLowerCase().includes(search.toLowerCase()))
          .sort((a, b) => b.createdAt - a.createdAt);
      },
      async create(ownerId, data) {
        const now = new Date();
        const task = { id: randomUUID(), owner: ownerId, status: 'todo', priority: 'medium', description: '', dueDate: null, ...data, createdAt: now, updatedAt: now };
        tasks.set(task.id, task);
        return task;
      },
      async update(ownerId, id, patch) {
        const task = tasks.get(id);
        if (!task || task.owner !== ownerId) return null;
        Object.assign(task, patch, { updatedAt: new Date() });
        return task;
      },
      async remove(ownerId, id) {
        const task = tasks.get(id);
        if (!task || task.owner !== ownerId) return false;
        return tasks.delete(id);
      },
    },
  };
}
