# JobAI — Migration and Repair Notes

## Changes in this version

- Replaced the SQLite persistence layer with MySQL 8 using `mysql2`.
- Added automatic MySQL database/table initialization and demo-data seeding.
- Added `.env.example` for local MySQL connection settings; real `.env` credentials are ignored by Git.
- Migrated the Database Explorer to MySQL metadata (`information_schema`) and MySQL version reporting.
- Reworked the SQL playground to use temporary per-user tables and allow a single read-only `SELECT`/`WITH` query.
- Preserved the REST API contract used by the React contexts and pages.
- Added CSV export for the currently selected application-tracker view.
- Updated setup instructions, database documentation and viva material to describe MySQL rather than SQLite.

## Important setup note

A running MySQL Server is required. Copy `.env.example` to `.env`, set the MySQL credentials, run `npm install`, and then `npm run dev`. The backend creates `jobai_db` and its tables automatically if the configured MySQL account has permission to do so.

## Validation status

- JavaScript syntax checks are run for the edited Node backend files.
- The frontend bundle and live API integration require dependency installation and a reachable MySQL Server. They must be verified on the target computer after configuring `.env`; this archive does not claim a live MySQL integration test has passed in an environment without a MySQL service.

## Before the viva

1. Start MySQL Server and confirm the service is running.
2. Check `.env` values and run `npm install` once.
3. Start with `npm run dev` and open `/api/health` to confirm `engine: MySQL 8 (mysql2)`.
4. Log in with the demo account and show the application tracker, CSV export, analytics and MySQL Database Explorer.
5. In MySQL Workbench, show the tables, primary/foreign keys, and the JOIN/GROUP BY examples in `DATABASE.md`.
