# JobAI 2.1 — engineering update

## Implemented
- Genuine backend SSE route `POST /api/copilot/stream` streams OpenAI-compatible provider chunks to the browser.
- Copilot supports incremental rendering, stop/cancel via AbortController, retry/regenerate, saved conversations, recent-message context, and time-to-first-token/total-time metrics.
- Conversation ownership is checked on history endpoints; messages use existing MySQL `ai_conversations` and `ai_messages` tables.
- Configurable timeout (`AI_TIMEOUT_MS`) and output cap (`AI_MAX_TOKENS`); provider key remains backend-only.
- CORS uses an explicit `CORS_ORIGINS` allowlist. Demo login can be disabled in production or with `ALLOW_DEMO_LOGIN=false`.

## Remaining production blockers
This is a targeted upgrade, not completion of every requested module.
- MySQL still uses a synchronous worker facade and `Atomics.wait()`; async pool migration is NOT done.
- Assessments still save aggregate scores only. Per-question answer keys/review/explanations, server-side scoring, filters, retries and full attempt history are NOT implemented.
- Resume OCR, secure object storage, complete AI rewriting and end-to-end resume validation are NOT complete.
- TrustScan remains heuristic; URL reputation, identity verification, OCR, duplicate detection, community reports and moderation are NOT implemented. Never treat it as a fraud verdict.
- Job discovery still uses seeded/sample data; live provider integrations are NOT enabled.
- Razorpay payments/webhooks/refunds/renewals are NOT implemented. Do not accept payments.
- Admin RBAC/dashboard, full AI interview/voice workflow, LinkedIn/GitHub analyzers, cover-letter and application assistant are NOT implemented.
- AI token/cost accounting is NOT implemented; existing usage counter remains.

## Setup
Copy `.env.example` to `.env`, enter MySQL credentials and Gemini key locally, then run `npm install` and `npm run dev`. Never commit `.env`. Model availability and free quota depend on the Google AI project.

## Copilot endpoints
- `POST /api/copilot/stream`: authenticated SSE; emits `meta`, `token`, `done` or `error`.
- `GET /api/copilot/conversations`: list the current user's conversations.
- `GET /api/copilot/conversations/:id`: fetch messages for a conversation owned by the current user.
- Legacy `POST /api/copilot` remains for backward compatibility.

See `TESTING_REPORT.md`; no live MySQL/Gemini/Razorpay/E2E success is claimed.
