# API additions — JobAI 2.0

All endpoints below require the existing bearer session unless noted.

- `GET /api/plans` — current plan, configured plan limits and monthly usage.
- `POST /api/plans/demo-upgrade` — local preview only; body `{ "plan": "pro" | "premium" }`; blocked in production and unless `ALLOW_DEMO_UPGRADE=true`.
- `GET /api/trustscan` — latest scan history for the signed-in user.
- `POST /api/trustscan` — body `{ "content": "...", "company": "...", "email": "...", "inputType": "description|url|email|offer" }`; returns heuristic risk score, findings, disclaimer and remaining usage.
- `POST /api/copilot` — body `{ "message": "..." }`; requires backend AI provider configuration.

TrustScan and plan usage are stored in MySQL and scoped to the authenticated user. Monthly limits are currently enforced on TrustScan and Career Copilot only; existing resume/interview features are not yet connected to the entitlement middleware. The API does not claim a company or job has been independently verified.


## JobAI 2.2 endpoints

- `GET /api/assessments/topics` — safe topic metadata.
- `POST /api/assessments/start` — starts a server-owned attempt; body `{ "topicId": "javascript", "shuffle": true }`. Optional `questionIds` supports incorrect-question retry. The response does not include answer keys.
- `POST /api/assessments/:attemptId/submit` — submits `{ "answers": { "javascript-1": 1 }, "durationSeconds": 120 }`; the server calculates the score.
- `GET /api/assessments/:attemptId` — retrieves detailed review after submission; only the attempt owner can access it.
- `GET /api/skill-attempts` — aggregate attempt history. `POST /api/skill-attempts` is retired and returns HTTP 410 because client-submitted scores are not trusted.
- `GET /api/copilot/conversations?q=term` — searches the signed-in user's conversation titles and messages.
- `PATCH /api/copilot/conversations/:id` — renames an owned conversation with `{ "title": "New title" }`.
- `DELETE /api/copilot/conversations/:id` — deletes an owned conversation and its messages.
