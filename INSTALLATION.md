# JobAI 2.2 — Windows Installation

## Requirements
- Windows 10/11
- Node.js 22.13+ and npm 10+
- MySQL Server 8 (MySQL Workbench is optional but useful for inspecting the database)

## Setup
1. Extract `JOBAI_2.2_COMPLETE.zip` into a new folder. Keep your existing 2.1 folder as a backup.
2. Open the extracted folder in PowerShell or VS Code.
3. Run `Copy-Item .env.example .env`.
4. Edit `.env` and set the MySQL host, port, username, password, and database. Set `AI_API_KEY` only if you want to use Career Copilot.
5. Start MySQL Server 8.
6. Run `npm run setup` (or `npm install`) and wait for it to finish.
7. Run `npm run db:migrate` to apply the schema in `database/mysql_schema.sql`.
8. Run `npm run db:seed` to insert/update bundled sample job records. These are demo/sample records, not live vacancies.
9. Run `npm run dev` to start the API and Vite development server.
10. Open `http://localhost:5173` in Chrome or Edge. API health is available at `http://localhost:3001/api/health`.

## MySQL Workbench
- Start the local MySQL 8 connection.
- Confirm the credentials match `.env`.
- `npm run db:migrate` creates the configured database and tables from the SQL schema.
- Refresh Schemas in Workbench and inspect the configured database.

## AI Copilot
Set `AI_API_KEY`, `AI_API_URL`, and `AI_MODEL` in `.env`. Keep the key on the backend only. Provider availability, model access, and quotas depend on the credentials and provider account. If the key is missing, Copilot reports that AI is not configured.

## Tests and production build
- `npm test` runs the included Node unit tests.
- `npm run check:server` checks backend JavaScript syntax.
- `npm run build` creates the Vite production build (requires successful dependency installation).

## Important limitations
See `docs/JOBAI_2.2_AUDIT_AND_LIMITATIONS.md` and `TESTING_REPORT.md`. The build does not include the full async database rewrite, full admin portal, active live-job/OCR/reputation/SMTP providers, or full production security hardening. Do not deploy it publicly as production-ready without completing those items and running integration tests.

## Demo login
`sujal@example.com` / `password123` may be created for local evaluation when demo login is enabled. Disable demo login and change/remove demo credentials before any public deployment.

## Development-only plan preview
`ALLOW_DEMO_UPGRADE=true` is for local development only. It does not collect payment or represent a paid subscription. Razorpay remains intentionally excluded.
