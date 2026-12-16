# Repository workflow

## Product direction

The active project is **VIE · 记忆的形状 (The Shape of Memory)**, an interactive digital artwork for a personal blog. Read [the direction](docs/vie-vision.md) and [P0 progress](docs/vie-p0.md) before planning product changes. Keep the current stage and its verification evidence up to date. Older album roadmaps describe historical scope.

Keep the standalone work at `/g/art/memory` independent of accounts, remote galleries and private media. The only supported authenticated UI is the archive at `/app/private-space`. Preserve its session, owner UUID and original objects. Keep old album, share, preview and admin sources for isolated compatibility and rollback; do not restore those routes in production. Read [the release boundary](docs/product-cutover.md).

## Release

Work directly on `main`. Do not create feature branches or branch-based worktrees. Keep production release code and its Flyway migrations on `main`. A push to `main` that changes application or infrastructure files triggers production deployment.

## Preventing repeated release regressions

- Treat applied Flyway migrations as immutable. Add a new migration for follow-up changes; do not edit migration history or patch it in the deploy workflow.
- Before pushing application or infrastructure changes to `main`, run the checks required by `docs/testing-guide.md` for the changed paths and record any checks that could not run. The Quality workflow is manual; deployment separately runs the Nginx boundary smoke before uploading assets.
- For viewer changes that affect 3D, keep ordinary album startup independent of the spatial engine, and verify narrow-screen framing, reduced motion, pagination, resource limits, and existing share/preview access.
