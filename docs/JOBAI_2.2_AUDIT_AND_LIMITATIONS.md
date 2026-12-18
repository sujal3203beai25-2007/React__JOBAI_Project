# JobAI 2.2 — implementation audit and limitations

## Scope of this build

This is an additive upgrade of the existing JobAI 2.1 repository. It is not a claim that every requirement in the master prompt has been completed. Existing modules have been retained.

## Implemented in this 2.2 working build

- Assessment question bank is now read by the backend for assessment start and grading.
- The assessment start API returns question text and options without correct-answer indexes or explanations.
- Server-side grading calculates correct, incorrect, unanswered, score, percentage, and pass status.
- Assessment attempts and private question/answer snapshots are persisted in MySQL in `assessment_attempt_details`; aggregate attempt history remains in `skill_attempts`.
- Review API checks authenticated ownership and returns question-level answer review only after submission.
- Assessment UI provides result summary, all/correct/incorrect/unanswered filters, bookmarks in the current review view only (not persisted), full retake, incorrect-question retry, and previous-attempt review for attempts created through the new API.
- Legacy client-submitted score writes to `POST /api/skill-attempts` are rejected with HTTP 410.
- Added pure assessment grading functions and four automated unit tests.
- Added additive SQL migration and `db:migrate` / `db:seed` scripts.
- Career Copilot conversation search, rename, and delete endpoints/UI were added; conversation actions are scoped to the authenticated owner.
- Copilot system context now includes the authenticated user's name and stated career goal. It does not infer skills or experience that were not provided.

## Existing features retained from 2.1

- React/Vite application and existing route/page structure.
- Node HTTP API and MySQL persistence layer.
- Existing authentication/session flow, user settings, resume modules, job/application pages, TrustScan, roadmap, interview practice, plan/usage pages, and streaming Career Copilot.
- Existing sample job records and seeded demo workflows.

## Known incomplete requirements

The following requirements from the master prompt are not complete in this build:

1. **Database architecture:** `server/db.js` still uses a worker thread and `Atomics.wait()` synchronous facade. This has not been converted to an asynchronous `mysql2` pool, and the server route architecture still depends on synchronous DB calls.
2. **Authentication/security:** bearer tokens remain stored in browser localStorage. Email verification, password reset, refresh-token rotation, full CSRF strategy, broad rate limiting, account export/deletion verification, and comprehensive security audit are not implemented end-to-end.
3. **Resume intelligence:** current parsing is browser-side and supports the existing formats only. Scanned-PDF OCR, configurable OCR provider, robust DOC parsing, server-side secure file storage, comprehensive resume versioning, and complete DOCX/PDF builder export workflows are not verified as complete.
4. **TrustScan:** current rules are heuristic and based on user-supplied text. No external domain reputation, company registry, recruiter identity, lookalike-domain, or authoritative vacancy verification provider is active.
5. **Live jobs:** Job Search uses bundled/sample records. `src/services/mockJobApi.js` is a mock/bundled data source; no legitimate live job provider is configured. These records must not be presented as current live vacancies.
6. **Job matcher:** explainable weighted matching against verified resume data and full skill/qualification gap analytics remain incomplete.
7. **Assessment:** the server now owns grading, but the current bank is still the bundled static question bank. Topic/difficulty taxonomy, AI mistake analysis, server-persisted bookmarks, question reporting/moderation, coding sandbox execution, and rich per-question authored explanations are not complete. The fallback explanation is intentionally generic where a question has no authored explanation.
8. **Mock interviews:** dynamic AI follow-ups and genuine AI evaluation are not verified as complete; static question-bank practice remains in the project.
9. **Roadmap/dashboard:** AI recalculation, notifications/reminders, complete activity-backed readiness score, and analytics are not complete.
10. **Application tracker:** current status model and interface do not yet cover every requested status, Kanban/list workflows, follow-up reminders, and export.
11. **Admin/subscriptions:** no complete backend-protected admin portal or admin user-management workflows exist. Existing demo plan switching is development-only; it is not a payment or paid subscription flow. Razorpay remains intentionally excluded.
12. **Notifications/email:** SMTP-backed account and notification email workflows are not implemented. SMTP variables in `.env.example` are configuration placeholders only.
13. **UI/UX:** the existing visual system has not received a full responsive redesign and accessibility audit.
14. **Production deployment:** no production hosting, TLS, production secrets, external provider credentials, or real production database has been configured or verified.

## Data integrity note for old assessment history

Attempts created by the old 2.1 client may have only aggregate scores and no private question snapshot. They remain visible in the aggregate history endpoint, but detailed review is available only for attempts created with the new 2.2 assessment endpoints. The server will return `404` for an old attempt without a review snapshot rather than invent answers.

## Required configuration

- MySQL 8 credentials in `.env`.
- Gemini-compatible API key and model in `.env` to use Career Copilot.
- SMTP, OCR, job provider, reputation provider, and voice credentials are not currently required for the modules to start, because those integrations are not active in this build.
- Never commit `.env` or share API keys/passwords in screenshots.

## Verification status

See `TESTING_REPORT.md`. Unit tests for assessment grading and Node syntax checks ran successfully. Dependency installation timed out in this build environment, so the Vite production build, frontend runtime, MySQL migration execution, and authenticated API integration workflows could not be verified here.
