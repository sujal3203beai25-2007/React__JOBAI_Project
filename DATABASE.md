# JobAI — Database & API Guide

JobAI stores everything in a **SQLite** database file: `server/data/jobai.db` (created and seeded automatically the first time the server starts).

| Layer | Technology |
|---|---|
| Database | SQLite via Node's built-in `node:sqlite` (needs **Node.js 22.13+**) |
| API | Plain `node:http` REST server (`server/index.js`) — no Express, no extra packages |
| Password security | `crypto.scrypt` + random salt, `timingSafeEqual` |
| Sessions | Random 256-bit bearer tokens in the `sessions` table (14-day expiry) |
| Front end | `src/services/api.js` (fetch wrapper) used by the React contexts/pages |

## Running

```bash
npm install        # same dependencies as before — nothing new
npm run dev        # starts the database API (port 3001) AND the Vite app (port 5173)
```

Other scripts: `npm run server` (API only), `npm run dev:client` (Vite only), `npm start` (build the app and serve everything from port 3001).

**Demo account** (re-created automatically): `sujal@example.com` / `password123`, or use the one-click demo buttons.

To start from a clean database, stop the server and delete the `server/data/` folder.

## Tables (ER summary)

```
users ──< sessions
  │ ──< applications           (PK user_id+id)
  │ ──< saved_jobs >── jobs    (many-to-many, PK user_id+job_id)
  │ ──< resume_analyses        (history; is_current flag)
  │ ──< skill_attempts
  │ ──< interview_sessions
  │ ──< activity_log
  │ ──1 resume_builder
  │ ──1 roadmap_progress
  └─ ──1 user_settings
```

All child tables reference `users(id)` with `ON DELETE CASCADE`. `applications.status` has a `CHECK` constraint (`Applied / Interviewing / Offered / Rejected`). Indexes exist on the common `(user_id, …)` lookups.

## REST endpoints (all under `/api`, JSON, Bearer token except auth/health)

| Method & path | Purpose |
|---|---|
| `GET /health` | DB status + row counts |
| `POST /auth/signup` · `/auth/login` · `/auth/demo` · `/auth/logout` · `GET /auth/me` | Accounts & sessions |
| `PATCH /profile` · `GET/PUT /settings` | Name, email, career goal, preferences |
| `GET /jobs` · `GET /jobs/:id` | Job catalog (search, location, pagination) |
| `GET /saved-jobs` · `PUT/DELETE /saved-jobs/:jobId` | Bookmarks |
| `GET/POST /applications` · `PATCH/DELETE /applications/:id` | Application CRUD |
| `GET/POST/DELETE /resume/analysis` · `GET /resume/history` · `POST /resume/history/:id/restore` · `DELETE /resume/history/:id` | Resume analysis + version history |
| `GET/PUT /resume/builder` | Resume Builder form |
| `GET/POST /skill-attempts` · `GET/POST /interview-sessions` | Quiz & interview results |
| `GET/PUT /roadmap` | Roadmap milestones |
| `GET /analytics` · `GET /activity` | SQL aggregates and activity timeline for the Dashboard |
| `GET /export` · `DELETE /account/data` · `DELETE /account` | Download / reset / delete personal data |
| `GET /db/overview` · `GET /db/table/:name` · `POST /db/query` | Database Explorer + read-only SQL playground |

## Security notes

* Every SQL statement with user input uses prepared statements (`?` placeholders).
* The SQL playground allows a single `SELECT`, runs on a read-only connection, and only sees *your* rows through temporary views.
* This is built for local/academic use. Before deploying publicly add HTTPS, rate limiting and restrict CORS.
