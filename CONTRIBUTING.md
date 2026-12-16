# Contributing

Read the [VIE direction](docs/vie-vision.md), [current milestones](docs/vie-p0.md) and [verification guide](docs/testing-guide.md) first. Describe the visitor interaction changed, how to reproduce it and what was verified. Keep the public artwork and private archive independent. Old album access paths are only exercised in isolated compatibility builds.

Work directly on `main`. Application and infrastructure pushes to `main` deploy to production. Run the relevant checks and record any gaps before a release.

## Commit and push policy

- Every commit must use the repository author name `creatawork`.
- Every commit must use `113406486+creatawork@users.noreply.github.com`.
- Do not add AI agent names, generated-by attribution, `Co-authored-by` trailers, or other AI-related metadata to commit messages.
- Review the staged file list before committing. Push only commits that follow these rules.

The repository-local Git configuration is the source of truth:

```text
user.name=creatawork
user.email=113406486+creatawork@users.noreply.github.com
```
