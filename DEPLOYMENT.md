# Deployment notes

This project currently serves the built Vite frontend and API from one Node process (`npm start`). For a split deployment, configure the Vite `/api` proxy only for local development and set the frontend API base URL to the HTTPS backend origin; configure exact CORS origins on the API. Provision MySQL 8 with TLS, backups, least-privilege credentials and network restrictions. Set all secrets in the hosting provider's environment manager, never in the repository.

**Do not launch paid subscriptions yet.** Razorpay order/webhook verification and the admin control plane remain unimplemented. Configure AI billing and usage ceilings before enabling Copilot for public users. Complete the security and legal checklist before accepting real user documents.
