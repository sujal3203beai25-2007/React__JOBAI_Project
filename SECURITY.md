# Security notes and launch checklist

- Passwords are salted and derived with Node.js scrypt in the current backend.
- API endpoints use bearer sessions and parameterized MySQL queries.
- TrustScan is heuristic text screening; it does not verify corporate identity, URL reputation, DNS, or employer legitimacy.
- Copilot API keys stay on the server. Obtain user consent before sending personal data to an AI provider.
- Configure HTTPS, strict CORS allowlists, secure cookie/session strategy, rate limits, upload scanning, backups, retention policies, privacy/terms/refund documents and a vulnerability review before launch.
- Add email verification, password reset, CSRF protection if cookie auth is adopted, audit events, export/deletion verification and DPDP-compliant notices/consent workflows.
- Do not store raw resumes or offer letters in publicly accessible folders.
