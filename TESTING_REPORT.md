# JobAI 2.2 Testing Report

Date: 2026-12-14

## Passed

- `node --check server/index.js`
- `node --check server/db.js`
- `node --check server/mysql-worker.js`
- `node --check server/assessment.js`
- `node --check scripts/migrate.js`
- `node --check scripts/seed.js`
- `npm run check:server`
- `npm test` — 4 tests passed:
  - Public assessment payload does not expose answer keys.
  - Server grading counts correct and incorrect answers.
  - Invalid/missing answer indexes are treated as unanswered.
  - Retry selection includes only requested questions.
- SQL migration file and schema additions were inspected for consistency with the existing MySQL table definitions.

## Not run / not verified

- `npm ci` / dependency installation: attempted, but timed out in the execution environment; `node_modules` was not installed.
- Vite frontend production build.
- Browser-level React assessment workflow.
- MySQL 8 connection, migration execution, and seed execution against a live database.
- Authenticated API integration tests and cross-user isolation tests against MySQL.
- Gemini streaming using a real user API key.
- Resume OCR, live job provider, external TrustScan reputation providers, SMTP, voice, and payment integrations.
- Full end-to-end test suite for all application modules.

No item in the “Not run / not verified” section should be treated as passed.
