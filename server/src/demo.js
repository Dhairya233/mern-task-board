// Runs the real API with in-memory storage and a ready-made demo account, so the app can be tried
// (and screenshots taken) without installing MongoDB. Data disappears when the process stops.
import bcrypt from 'bcryptjs';
import { createApp } from './app.js';
import { createMemoryRepos } from './db/memory.js';

const { PORT = 4000, CORS_ORIGIN = 'http://localhost:5173' } = process.env;
const repos = createMemoryRepos();

const user = await repos.users.create({ email: 'demo@example.com', name: 'Demo', passwordHash: await bcrypt.hash('demo-password', 10) });
const day = 24 * 60 * 60 * 1000;
const seed = [
  { title: 'Write the project README', priority: 'high', status: 'doing', description: 'Screenshots, architecture and security notes' },
  { title: 'Review pull request', priority: 'medium', status: 'todo', dueDate: new Date(Date.now() - 2 * day) },
  { title: 'Plan next sprint', priority: 'low', status: 'todo' },
  { title: 'Set up CI pipeline', priority: 'high', status: 'done' },
  { title: 'Fix login rate limit bug', priority: 'medium', status: 'done' },
];
for (const [i, t] of seed.reverse().entries()) {
  await repos.tasks.create(user.id, t);
  await new Promise((r) => setTimeout(r, 5 + i)); // distinct creation times keep the order stable
}

createApp({ repos, jwtSecret: 'demo-secret-not-for-production', corsOrigin: CORS_ORIGIN }).listen(PORT, () => {
  console.log(`Demo API on http://localhost:${PORT}  (log in with demo@example.com / demo-password)`);
});
