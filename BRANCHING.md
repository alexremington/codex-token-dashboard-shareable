# Branching Workflow

This repo uses a private/public split:

- `main`: private working branch, tracked by `origin/main`.
- `shareable`: public-safe source branch, tracked by `origin/shareable`.
- `origin`: private GitHub repo.
- `public`: public mirror repo.

## Normal Work

Work on `main` by default:

```bash
git switch main
npm run check
git add .
git commit -m "Describe the change"
git push origin main
```

## Public-Safe Publishing

When a change is ready to mirror:

```bash
git switch main
git branch -f shareable main
git switch shareable
npm run check:shareable -- shareable
git push origin main shareable
git push public shareable:main
```

Keep the `public` remote updated only from the validated `shareable` tip. Do not push ad hoc commits directly to `public`.

## Releases

Create releases from known-good tags:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Push tags to `origin` from validated `main` commits only.
