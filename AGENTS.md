# Repository workflow

Work directly on `main`. Do not create feature branches or branch-based worktrees. Keep production release code and its Flyway migrations on `main`. A push to `main` that changes application or infrastructure files triggers production deployment.

## Preventing repeated release regressions

- Treat applied Flyway migrations as immutable. Add a new migration for follow-up changes; do not edit migration history or patch it in the deploy workflow.
- Before pushing application or infrastructure changes to `main`, run the checks required by `docs/testing-guide.md` for the changed paths and record any checks that could not run. The Quality workflow is manual and does not automatically gate production deployment.
- For viewer changes that affect 3D, keep ordinary album startup independent of the spatial engine, and verify narrow-screen framing, reduced motion, pagination, resource limits, and existing share/preview access.
