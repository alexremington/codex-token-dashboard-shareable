# Branching Workflow

This repo uses `main` for day-to-day work today. The live remote currently exposes only `origin/main`.

## Branches

- `main`: the active branch for implementation, release prep, and teammate handoff.

If this repo later introduces a public-safe branch, use the same pattern as Duplicate Reviewer:

- `shareable`: public-safe source branch.
- `public`: public mirror remote.

## Normal Work

Work on `main` by default:

```bash
git switch main
npm run check
git add .
git commit -m "Describe the change"
git push
```

## Public-Safe Review

If a public-safe snapshot is needed, prepare it deliberately from `main` and run `npm run check:shareable` on the intended ref before sharing it.

## Releases

Create releases from known-good tags:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Push tags to `origin` from validated `main` commits only.
