# Environment variables

| Variable | Purpose |
|---|---|
| MYSQL_HOST / MYSQL_PORT | MySQL server address and port |
| MYSQL_USER / MYSQL_PASSWORD | Backend-only database credentials |
| MYSQL_DATABASE | Database name (default `jobai_db`) |
| PORT | API/static server port (default 3001) |
| AI_API_KEY | Backend-only AI provider key |
| AI_API_URL | OpenAI-compatible chat completions URL |
| AI_MODEL | Provider model identifier |
| ALLOW_DEMO_UPGRADE | Local-only entitlement preview; never enable in production |
| NODE_ENV | Set `production` on production hosts |
| RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET | Reserved for future verified Razorpay integration; not yet activated by this build |
