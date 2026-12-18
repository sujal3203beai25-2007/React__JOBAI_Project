# Changelog — JobAI 2.0 foundation

- Preserved the existing React/Vite and Node/MySQL application.
- Added TrustScan heuristic scanner, per-user MySQL report history and clear risk disclaimers.
- Added Career Copilot UI and backend-configurable OpenAI-compatible API integration.
- Added Free/Pro/Premium plan catalogue, server-side monthly feature usage counters and entitlement checks for TrustScan/Copilot.
- Added plan overview UI and a local-only development plan preview (never represents a payment).
- Added additive MySQL tables, API and setup/security documentation.
- Razorpay payments, admin dashboard/RBAC, email verification/password reset, OCR, verified live job feeds and full production hardening remain outstanding.


# JobAI 2.2 targeted upgrade — 2026-12-14

- Added server-side assessment question snapshots, grading, ownership-checked review, and persistent attempt detail records.
- Added assessment result filters, unanswered answers, bookmarked review questions, attempt history, and incorrect-question retry.
- Disabled legacy client-submitted assessment scores.
- Added Copilot conversation search, rename, and delete.
- Added additive assessment SQL migration, database migration/seed scripts, and four assessment unit tests.
- Full 2.2 acceptance criteria are not yet met; see `docs/JOBAI_2.2_AUDIT_AND_LIMITATIONS.md`.
