# Admin setup

A protected admin dashboard and role-based admin account provisioning are not included in this release. Do not expose the database explorer as an admin panel. Before launch, add an explicit role column, secure first-admin bootstrap through a one-time server-side command, MFA for administrators, audited admin APIs, and tests proving normal accounts cannot access them. No hardcoded admin credentials are provided.
