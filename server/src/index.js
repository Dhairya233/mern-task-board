import { createApp } from './app.js';
import { connect, createMongoRepos } from './db/mongo.js';
import mongoose from 'mongoose';

const {
  MONGO_URI = 'mongodb://127.0.0.1:27017/taskboard',
  JWT_SECRET,
  PORT = 4000,
  CORS_ORIGIN = 'http://localhost:5173',
  TRUST_PROXY = 'false',
} = process.env;

if (!JWT_SECRET || JWT_SECRET.length < 16) {
  console.error('Set JWT_SECRET (at least 16 characters). Example: JWT_SECRET=$(openssl rand -hex 32) npm start');
  process.exit(1);
}

try {
  await connect(MONGO_URI);
} catch (err) {
  console.error(`Could not connect to MongoDB at ${MONGO_URI.replace(/\/\/.*@/, '//***@')}: ${err.message}`);
  console.error('Start it with: docker compose up -d');
  process.exit(1);
}

const app = createApp({
  repos: createMongoRepos(),
  jwtSecret: JWT_SECRET,
  corsOrigin: CORS_ORIGIN,
  trustProxy: TRUST_PROXY === 'true' ? 1 : false,
});
const server = app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`));

// finish in-flight requests and close the database cleanly on Ctrl+C or `docker stop`
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  });
}
