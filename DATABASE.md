# JobAI — MySQL Database & API Guide

JobAI now uses **MySQL 8 with the `mysql2` driver**. The Node.js REST API connects to MySQL; the React application continues to communicate through `/api/*` endpoints. On first start, the backend creates the `jobai_db` database (or the configured database), creates the relational tables, seeds the job catalogue, and creates the demo account.

## 1. Requirements

- Node.js 22.13 or newer
- MySQL Server 8.0 or newer, running locally
- A MySQL account that can create a database and tables (or a pre-created database with table privileges)

## 2. Configure the database

1. Start MySQL Server (for example, using MySQL Workbench or the MySQL Windows service).
2. Copy `.env.example` to `.env` in the project root.
3. Set your own MySQL username and password in `.env`:

```env
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=your_mysql_password
MYSQL_DATABASE=jobai_db
PORT=3001
```

Do not commit `.env` or share your database password. The example file contains placeholders only.

## 3. Install and run

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The REST API health endpoint is `http://localhost:3001/api/health`.

The first server start automatically creates the database schema and demo data. Demo login:

- Email: `sujal@example.com`
- Password: `password123`

For a production build, run `npm run build`, then `npm start`.

## 4. Relational schema

| Table | Purpose | Relationship |
|---|---|---|
| `users` | Account and password hash | Parent table |
| `sessions` | Bearer-token sessions | Many sessions belong to one user |
| `jobs` | Seeded job catalogue | Referenced by saved jobs |
| `saved_jobs` | User bookmarks | Many-to-many bridge between users and jobs |
| `applications` | Application pipeline and notes | Many applications belong to one user |
| `resume_analyses` | Resume score history and JSON payload | One user has many analyses |
| `resume_builder` | Saved resume-builder fields | One-to-one with user |
| `skill_attempts` | Skill quiz attempts | Many attempts belong to one user |
| `interview_sessions` | Interview practice history | Many sessions belong to one user |
| `roadmap_progress` | Career roadmap milestones | One-to-one with user |
| `user_settings` | User preferences | One-to-one with user |
| `activity_log` | User activity timeline | Many events belong to one user |

The schema uses InnoDB, primary keys, composite keys, foreign keys, `ON DELETE CASCADE`, unique constraints, an application-status ENUM, and indexes on frequently filtered columns. The saved-jobs relation is many-to-many.

## 5. API endpoints

All endpoints are under `/api`. Protected endpoints require a Bearer token.

| Method and path | Purpose |
|---|---|
| `GET /health` | MySQL connection health, database name, and table row counts |
| `POST /auth/signup`, `/auth/login`, `/auth/demo`, `/auth/logout`; `GET /auth/me` | Authentication and sessions |
| `PATCH /profile`; `GET/PUT /settings` | Profile and preferences |
| `GET /jobs`, `GET /jobs/:id` | Job catalogue, search, filters and pagination |
| `GET /saved-jobs`; `PUT/DELETE /saved-jobs/:jobId` | Bookmarks |
| `GET/POST /applications`; `PATCH/DELETE /applications/:id` | Application CRUD |
| `GET/POST/DELETE /resume/analysis`; `GET /resume/history` | Resume analysis and history |
| `GET/PUT /resume/builder` | Resume builder persistence |
| `GET/POST /skill-attempts`; `GET/POST /interview-sessions` | Assessment and interview history |
| `GET/PUT /roadmap` | Roadmap persistence |
| `GET /analytics`, `GET /activity` | SQL-powered dashboard insights |
| `GET /export`, `DELETE /account/data`, `DELETE /account` | Personal data export, reset and account deletion |
| `GET /db/overview`, `GET /db/table/:name`, `POST /db/query` | MySQL Database Explorer and SELECT-only playground |

## 6. Security and implementation notes

- Passwords are salted and hashed with Node.js `crypto.scrypt`; plain-text passwords are not stored.
- API data access uses parameterized SQL statements.
- The SQL playground accepts one `SELECT`/`WITH` statement only. Private tables are temporarily scoped to the authenticated user before the query runs; system schemas and sensitive columns are blocked.
- Account deletion relies on foreign-key cascade rules.
- This is a local academic project. A public production deployment should additionally use HTTPS, rate limiting, least-privilege DB credentials, robust audit logging, and managed secrets.

## 7. Viva demonstration queries

```sql
-- 1. Applications grouped by status
SELECT status, COUNT(*) AS total
FROM applications
GROUP BY status;

-- 2. Users and their applications (one-to-many JOIN)
SELECT u.name, a.company, a.role, a.status
FROM users u
JOIN applications a ON a.user_id = u.id;

-- 3. Saved jobs (many-to-many JOIN)
SELECT u.name, j.title, j.company
FROM saved_jobs s
JOIN users u ON u.id = s.user_id
JOIN jobs j ON j.id = s.job_id;

-- 4. Average skill score by topic
SELECT topic_name, ROUND(AVG(percentage), 1) AS average_score
FROM skill_attempts
GROUP BY topic_name;
```
