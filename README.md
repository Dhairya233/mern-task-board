# Task Board

[![CI](https://github.com/Dhairya233/mern-task-board/actions/workflows/ci.yml/badge.svg)](https://github.com/Dhairya233/mern-task-board/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Dhairya233/mern-task-board/actions/workflows/codeql.yml/badge.svg)](https://github.com/Dhairya233/mern-task-board/actions/workflows/codeql.yml)
[![Node](https://img.shields.io/badge/node-%E2%89%A5%2022.12-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

I built a full-stack task manager on the **MERN** stack: **M**ongoDB (Mongoose), **E**xpress, **R**eact (Vite) and **N**ode.js.
People register, log in and manage their own tasks. What I care about most is how I built it: a layered API,
defence in depth against the usual web attacks, and a test suite that proves each defence works.

<p align="center">
  <img src="docs/demo.gif" alt="Demo: log in, add a task, start it, filter and search" width="720">
</p>

<p align="center"><sub>
  Recorded from the real app by <code>npm run docs:capture</code>. A higher quality version is in
  <a href="docs/demo.mp4"><code>docs/demo.mp4</code></a>.
</sub></p>

<p align="center">
  <a href="docs/walkthrough.mp4"><img src="docs/video-thumbnail.png" alt="Video walkthrough: click to play" width="640"></a>
  <br><sub>Click to play my one-minute video walkthrough (with music and sound effects).</sub>
</p>


## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Architecture](#architecture)
- [API reference](#api-reference)
- [Configuration](#configuration)
- [Security](#security)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Design decisions](#design-decisions)
- [Limitations and next steps](#limitations-and-next-steps)

## Features

- **Accounts:** register and log in. Passwords are hashed with bcrypt and sessions are signed JWTs that expire after 2 hours.
- **Tasks:** create, list, search, filter by status, move through *To do → In progress → Done*, reopen and delete. Each task has a priority, an optional description and an optional due date, and overdue tasks are flagged.
- **Private by design:** every user sees only their own tasks.
- **Works without a database to try out:** `npm run demo` starts the real API with in-memory storage and sample data.

## Screenshots

| Log in | Your board |
| :---: | :---: |
| <img src="docs/screenshots/login.png" alt="Login form" width="380"> | <img src="docs/screenshots/board.png" alt="Task board with five tasks" width="380"> |
| **Add a task** | **Filter by status** |
| <img src="docs/screenshots/add-task.png" alt="A new high priority task at the top of the list" width="380"> | <img src="docs/screenshots/filter-done.png" alt="Only the finished tasks are shown" width="380"> |

## Quick start

You need **Node 22.12 or newer**. For the real database you also need Docker (or any MongoDB 6+).

### Try it in two minutes (no database)

```bash
# terminal 1: the API with sample data
cd server && npm install && npm run demo

# terminal 2: the React app
cd client && npm install && npm run dev
```

Open <http://localhost:5173> and log in with `demo@example.com` / `demo-password`. Data lives in memory and disappears when you stop the server.

> **Tip:** if your shell sets `NODE_ENV=production`, `npm install` silently skips the development dependencies (Vite, Vitest, supertest) and the app or the tests will not start. Use `npm install --include=dev` in that case.

### Run it with MongoDB

```bash
docker compose up -d                               # MongoDB, reachable from this machine only
cd server
npm install
cp .env.example .env                               # then set JWT_SECRET (openssl rand -hex 32)
npm start                                          # API on http://localhost:4000
cd ../client && npm install && npm run dev         # app on http://localhost:5173
```

The Vite dev server proxies `/api` to the API, so the browser only ever talks to one origin and no CORS setup is needed while developing.

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>React 18 + Vite"] -->|"/api (JSON + Bearer JWT)"| MW
    subgraph API["Express API"]
        MW["helmet · CORS · body limit · rate limit"] --> V["zod validation"]
        V --> A["JWT auth middleware"]
        A --> R["Routes: /auth and /tasks"]
    end
    R --> REPO{{"Repository interface<br/>users · tasks"}}
    REPO -->|production| M[("MongoDB via Mongoose")]
    REPO -.->|tests and demo| MEM[("In-memory store")]
```

How a login works:

```mermaid
sequenceDiagram
    participant U as Browser
    participant S as API
    participant D as Database
    U->>S: POST /api/auth/login (email, password)
    S->>S: rate limit, validate body
    S->>D: find user by email
    D-->>S: user or nothing
    S->>S: bcrypt compare (against a dummy hash if no user)
    alt valid
        S-->>U: 200 token (HS256, 2 h) and user
        U->>S: GET /api/tasks with Authorization Bearer token
        S->>S: verify signature and expiry, load user
        S->>D: tasks where owner = this user
        S-->>U: 200 tasks
    else invalid
        S-->>U: 401 invalid_credentials (same body and timing for both cases)
    end
```

## API reference

All routes live under `/api`. Responses are JSON and are never cached. Task routes need `Authorization: Bearer <token>`.

| Method | Route | Body / query | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET` | `/health` | | `200 { ok: true }` | |
| `POST` | `/auth/register` | `email`, `password` (8 to 72 bytes), optional `name` | `201 { token, user }` | `400`, `409` email taken, `429` |
| `POST` | `/auth/login` | `email`, `password` | `200 { token, user }` | `400`, `401`, `429` |
| `GET` | `/tasks` | optional `status` (`todo`, `doing`, `done`), `search` (max 60 chars) | `200 [task]`, newest first | `400`, `401` |
| `POST` | `/tasks` | `title` (1 to 120), optional `description`, `priority`, `dueDate` | `201 task` | `400`, `401` |
| `PATCH` | `/tasks/:id` | any of `title`, `description`, `status`, `priority`, `dueDate` (at least one) | `200 task` | `400`, `401`, `404` |
| `DELETE` | `/tasks/:id` | | `204` | `401`, `404` |

Errors look like `{ "error": "validation_failed", "details": [{ "field": "title", "message": "..." }] }`.

## Configuration

Read from environment variables. `npm start` and `npm run dev` also load `server/.env` if it exists (see [`server/.env.example`](server/.env.example)).

| Variable | Default | Meaning |
| --- | --- | --- |
| `JWT_SECRET` | none, **required** | Signing key, at least 16 characters. The server refuses to start without it. |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/taskboard` | MongoDB connection string |
| `PORT` | `4000` | API port |
| `CORS_ORIGIN` | `http://localhost:5173` | The only browser origin allowed to call the API |
| `TRUST_PROXY` | `false` | Set to `true` only behind a reverse proxy you control, so rate limiting sees real client IPs |

## Security

I wrote an automated test for each defence below. Run `cd server && npm test` to check them yourself.

| Threat | Defence | Proved by |
| --- | --- | --- |
| Stolen database leaks passwords | bcrypt hashes (cost 10); the hash is never returned by any route | `register then login returns a token and never the password hash` |
| Guessing which emails are registered | Same `401` body for a wrong password and an unknown email, **and the same work**: a dummy bcrypt comparison keeps response times equal | `wrong password and unknown email look identical`, `an unknown email takes as long to reject...` |
| Password brute force | Rate limit on `/auth` (50 per 15 min per IP) and on the whole API (600 per 15 min) | `login attempts are rate limited`, `the general API rate limit applies to every route` |
| Silent password truncation | bcrypt ignores bytes after 72, so longer passwords are refused instead of being half-checked | `passwords beyond bcrypt's 72-byte limit are refused...` |
| Forged, expired or downgraded tokens | `jwt.verify` pinned to `HS256`; tests cover wrong secret, expired, `alg: none`, `HS512` and a valid token for a deleted user | `task routes need a valid token`, `only HS256 tokens signed with the real secret are accepted` |
| Reading or changing someone else's tasks (IDOR) | Ownership is part of every database query (`{ _id, owner }`), so other people's tasks answer `404` | `users can never see, change or delete each other's tasks` and the same check on real MongoDB |
| Mass assignment (setting `owner`, `id`, timestamps) | zod `.strict()` schemas reject unknown fields | `input validation rejects...`, `mass assignment is blocked...` |
| NoSQL injection (`{"$ne": null}` and friends) | Every body and query is parsed by zod into plain strings and enums before it reaches Mongoose | `NoSQL-style operator objects are rejected...` |
| Regex injection and ReDoS through search | Search text is escaped before it becomes a Mongo regex and is capped at 60 characters | `search text is escaped...` (real MongoDB) |
| Oversized or malformed bodies | 10 KB body limit, clean `400` and `413` instead of crashes | `malformed JSON and oversized bodies are handled cleanly` |
| Information leaks in errors | Unexpected errors return a generic `500`; the stack and connection strings never leave the server | `unexpected errors return a generic 500...` |
| Clickjacking, MIME sniffing, caching of private data | `helmet` headers, no `X-Powered-By`, `Cache-Control: no-store` on every API response | `responses carry hardening headers and are never cached` |
| Weak configuration | The server will not start without a `JWT_SECRET` of at least 16 characters | `refuses to start with a weak signing secret` |
| Vulnerable dependencies | `npm audit` runs in CI and fails the build on high severity; Dependabot opens update PRs; CodeQL scans the code weekly | [CI workflow](.github/workflows/ci.yml) |

The security policy and the known trade-offs are in [`SECURITY.md`](SECURITY.md).

## Testing

```bash
cd server && npm test            # 22 API, security and schema tests (no database needed)
cd client && npm test            # 15 component and behaviour tests
cd client && npm run build       # production build
```

**Against a real MongoDB** (5 more tests, skipped unless a database is given):

```bash
docker run -d --rm -p 127.0.0.1:27017:27017 mongo:7
cd server && TEST_MONGO_URI=mongodb://127.0.0.1:27017/taskboard_test npm run test:integration
```

CI runs both suites on every push, with a MongoDB service container for the integration tests, then `npm audit` and the production build.

What is covered: registration and login, duplicate emails, password rules, forged, expired and `alg: none` tokens, the whole task lifecycle, cross-user access, validation, oversized and malformed bodies, rate limits, Mongoose schema rules, the repository contract on a real database, and the React behaviour (login, add, update failures, session expiry and logout).

### Regenerating the screenshots and video

```bash
cd server && npm run demo                 # terminal 1
cd client && npm run dev                  # terminal 2
cd client && npm run docs:capture         # terminal 3: needs Chrome or Edge, and ffmpeg for the video
```

## Project structure

```
.
├── client/                      React app (Vite)
│   ├── src/
│   │   ├── App.jsx              board screen: state, API calls, error and session handling
│   │   ├── AuthForm.jsx         login and registration form
│   │   ├── TaskList.jsx         presentational task list
│   │   ├── tasks.js             pure helpers: filtering, counts, status cycle, overdue
│   │   └── api.js               fetch wrapper, token kept in sessionStorage
│   ├── test/                    Vitest + Testing Library
│   └── scripts/capture-docs.mjs screenshot and video generator
├── server/
│   ├── src/
│   │   ├── app.js               Express app: middleware, validation, auth, routes
│   │   ├── index.js             production entry point (MongoDB, graceful shutdown)
│   │   ├── demo.js              same API with in-memory data and a demo user
│   │   └── db/                  repositories: mongo.js, memory.js and the Mongoose models
│   └── test/                    node:test + supertest (+ MongoDB integration tests)
├── docs/                        README media
├── docker-compose.yml           MongoDB for local development
└── .github/                     CI, CodeQL, Dependabot
```

## Design decisions

- **Repository layer.** I made the routes depend on a small interface (`users`, `tasks`) and wrote a MongoDB implementation and an in-memory one, so the whole API is tested through real HTTP requests in about a second, while I verify the same contract against a real database.
- **Ownership lives in the query.** I made `update` and `remove` filter by `{ _id, owner }`, so there is no separate "check, then act" step that could be raced or forgotten.
- **Validate at the edge, trust inside.** I let zod parse and replace `req.body` and `req.query`, so handlers only ever see validated, unknown-field-free data.
- **Compound index:** I chose `{ owner, status, createdAt }` to match the list query exactly.
- **Errors are data.** Every failure I return is a small JSON object with a stable `error` code the client can switch on.
- **Fails safe in the client too.** In my React code, failed actions show a message instead of failing silently, and an expired session (`401`) returns the user to the login form.

## Limitations and next steps

- I store the token in `sessionStorage`, which page scripts can read. An httpOnly cookie is stronger but needs CSRF protection.
- I have not added refresh tokens, email verification, password reset or account lockout.
- Registering with a taken email returns `409`, which reveals that the email exists (login does not).
- Things I would add next: drag-and-drop columns, due-date picker, Dockerfiles for the API and the client, end-to-end browser tests.

## Development timeline

| Date | Milestone |
| --- | --- |
| 10 Oct 2026 | Express API with validation, JWT auth, an in-memory repository and tests |
| 11 Oct 2026 | MongoDB repository, production entry point, Docker Compose and integration tests |
| 17 Oct 2026 | React client |
| 18 Oct 2026 | Screenshots, demo video and the capture script |
| 19 Oct 2026 | Documentation, CI, CodeQL and the security policy |

## License

[MIT](LICENSE)
