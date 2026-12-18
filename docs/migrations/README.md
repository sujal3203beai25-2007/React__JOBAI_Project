# Database migrations

The bootstrap schema already creates `ai_conversations` and `ai_messages`; this update reuses them and requires no destructive migration. The requested assessment response schema is not included because backend-authoritative question bank and answer-key validation have not yet been implemented. Preserve existing user tables when adding future migrations.
