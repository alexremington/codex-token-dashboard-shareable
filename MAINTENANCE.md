# Maintenance

This repo uses `main` for private work and `shareable` for public-safe publication.

## Branches And Remotes

- `main`: active working branch for implementation, releases, and teammate handoff.
- `shareable`: vetted public-safe source branch.
- `origin`: private GitHub repo.
- `public`: public mirror repo.

The private repo currently cannot use branch protection or rulesets without a GitHub plan upgrade, so local checks and deliberate push commands matter. If private protection becomes available, require `Repository checks` and `UI smoke test`.

## Private Changes

```bash
git switch main
npm run check
git add .
git commit -m "Describe the change"
git push origin main
```

## Public-Safe Review

Only prepare a public-safe snapshot intentionally, after reviewing local paths, usage data, and generated output. Create or update `shareable` from validated `main`, run `npm run check:shareable -- shareable`, then publish the vetted branch to the mirror.

## Never Commit

- Exported usage data.
- Real token values, access tokens, or secrets.
- Personal machine paths.
- OneDrive sync-state files.
- `dist/`, `data/`, `logs/`, `backups/`, `node_modules/`, or generated browser/test artifacts.

## Health Checks

- `npm run check`: server contract, syntax, and runtime checks.
- `npm run check:shareable`: public-safe scan for the selected ref.
- `npm run smoke:ui:local`: Playwright smoke test for the dashboard UI and local launcher.

## Releases

Tags that start with `v` run the release workflow and publish a source archive:

```bash
git tag v0.1.0
git push origin v0.1.0
```
