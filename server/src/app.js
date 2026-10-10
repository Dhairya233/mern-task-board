import bcrypt from 'bcryptjs';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { DuplicateError } from './errors.js';

const STATUSES = ['todo', 'doing', 'done'];
const PRIORITIES = ['low', 'medium', 'high'];

// bcrypt only uses the first 72 bytes of a password, so longer ones would be silently truncated
const BCRYPT_MAX_BYTES = 72;
const password = z
  .string()
  .min(8)
  .refine((p) => Buffer.byteLength(p, 'utf8') <= BCRYPT_MAX_BYTES, `must be at most ${BCRYPT_MAX_BYTES} bytes`);
const credentials = z.object({
  email: z.string().trim().email().max(120),
  password,
  name: z.string().trim().max(60).optional(),
});
const loginBody = z.object({ email: z.string().trim().email(), password: z.string().min(1) });
const taskFields = {
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000),
  status: z.enum(STATUSES),
  priority: z.enum(PRIORITIES),
  dueDate: z.coerce.date().nullable(),
};
const createTask = z.object({ title: taskFields.title, description: taskFields.description.optional(), priority: taskFields.priority.optional(), dueDate: taskFields.dueDate.optional() }).strict();
const updateTask = z.object(taskFields).partial().strict().refine((o) => Object.keys(o).length > 0, 'nothing to update');
const listQuery = z.object({ status: z.enum(STATUSES).optional(), search: z.string().max(60).optional() });

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name });
const publicTask = (t) => ({ id: t.id, title: t.title, description: t.description, status: t.status, priority: t.priority, dueDate: t.dueDate, createdAt: t.createdAt, updatedAt: t.updatedAt });

function validate(schema, source) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) return res.status(400).json({ error: 'validation_failed', details: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) });
    req[source] = parsed.data; // only validated, unknown-field-free data goes further
    next();
  };
}

export function createApp({ repos, jwtSecret, corsOrigin = '*', authLimit = 50, apiLimit = 600, trustProxy = false }) {
  if (!jwtSecret || jwtSecret.length < 16) throw new Error('JWT_SECRET must be at least 16 characters');
  const app = express();
  app.set('trust proxy', trustProxy); // only enable behind a proxy you control, or clients can fake their IP
  app.use(helmet());
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '10kb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store'); // responses hold personal data and must not be cached
    next();
  });
  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: apiLimit, standardHeaders: true, legacyHeaders: false }));

  // compared against when the email is unknown, so a miss costs the same time as a wrong password
  const dummyHash = bcrypt.hashSync('not-a-real-password', 10);

  const sign = (user) => jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: '2h' });
  const requireAuth = wrap(async (req, res, next) => {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'missing_token' });
    let payload;
    try {
      payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ error: 'invalid_token' });
    }
    const user = await repos.users.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'invalid_token' });
    req.user = user;
    next();
  });

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  const authRouter = express.Router();
  authRouter.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: authLimit, standardHeaders: true, legacyHeaders: false }));
  authRouter.post('/register', validate(credentials, 'body'), wrap(async (req, res) => {
    const { email, password, name } = req.body;
    try {
      const user = await repos.users.create({ email, name, passwordHash: await bcrypt.hash(password, 10) });
      res.status(201).json({ token: sign(user), user: publicUser(user) });
    } catch (err) {
      if (err instanceof DuplicateError) return res.status(409).json({ error: 'email_taken' });
      throw err;
    }
  }));
  authRouter.post('/login', validate(loginBody, 'body'), wrap(async (req, res) => {
    const user = await repos.users.findByEmail(req.body.email);
    // same answer AND same work whether the email or the password is wrong, so neither the
    // response nor its timing reveals which emails exist
    const matches = await bcrypt.compare(req.body.password, user ? user.passwordHash : dummyHash);
    if (!user || !matches) return res.status(401).json({ error: 'invalid_credentials' });
    res.json({ token: sign(user), user: publicUser(user) });
  }));
  app.use('/api/auth', authRouter);

  const tasks = express.Router();
  tasks.use(requireAuth);
  tasks.get('/', validate(listQuery, 'query'), wrap(async (req, res) => {
    res.json((await repos.tasks.list(req.user.id, req.query)).map(publicTask));
  }));
  tasks.post('/', validate(createTask, 'body'), wrap(async (req, res) => {
    res.status(201).json(publicTask(await repos.tasks.create(req.user.id, req.body)));
  }));
  tasks.patch('/:id', validate(updateTask, 'body'), wrap(async (req, res) => {
    const task = await repos.tasks.update(req.user.id, req.params.id, req.body);
    task ? res.json(publicTask(task)) : res.status(404).json({ error: 'not_found' });
  }));
  tasks.delete('/:id', wrap(async (req, res) => {
    (await repos.tasks.remove(req.user.id, req.params.id)) ? res.status(204).end() : res.status(404).json({ error: 'not_found' });
  }));
  app.use('/api/tasks', tasks);

  app.use((req, res) => res.status(404).json({ error: 'not_found' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_json' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'too_large' });
    console.error(err);
    res.status(500).json({ error: 'server_error' }); // never leak internals
  });
  return app;
}
