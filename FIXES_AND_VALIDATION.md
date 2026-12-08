# JobAI repair notes

## Fixes applied

- Secured the SQL playground against explicit SQLite schema-qualified queries such as `main.users`, which could bypass the per-user temporary views. SQLite internal catalog tables are also blocked.
- Preserved direct first-visit navigation to `/signup` through the loading screen instead of always redirecting unauthenticated visitors to `/login`.
- Removed the account-agnostic resume local-storage cache and gated resume data on the currently hydrated user, preventing one account's resume information from appearing while another account is active or loading.

## Validation performed

- Checked all local relative imports; no missing local imports were found.
- Ran Node syntax checks on the backend and script JavaScript files.
- Started the SQLite API and ran an integration smoke test covering health, signup, authentication, job listing, bookmarks, application CRUD, resume analysis/builder, roadmap, settings, database overview, and read-only SQL queries.
- Verified that a schema-qualified `main.users` query is rejected by the SQL playground.

The frontend production build and Oxlint could not be executed in the repair environment because the uploaded `node_modules` contained Windows-only native binaries, while the repair environment is Linux. The repaired archive therefore excludes `node_modules`; install dependencies on the target Windows machine with `npm install` before running/building the app.

## Run on Windows

1. Install Node.js 22.13 or newer.
2. Extract this ZIP and open PowerShell in the `JOBAI_FINAL` folder.
3. Run `npm install`.
4. Run `npm run dev` and open `http://localhost:5173`.
5. For a production build, run `npm run build`; then run `npm start`.

The SQLite database is created automatically in `server/data/` on first start.
