# Changesets

We use [Changesets](https://github.com/changesets/changesets) to manage versions and changelogs.

## When to add a changeset

Every PR targeting `main` must add a new, non-empty changeset for `@zyfai/sdk`, including docs, examples, tests, and CI changes. Add it on the **feature branch** with the first implementation commit. Describe the actual change and use a patch bump for maintenance work. Empty changesets and edits to an existing changeset do not satisfy CI.

Agents (Cursor harness): if you touch `src/` API surface in `zyfai-sdk`, create or update a changeset in the same branch before finishing the task.

## How

```bash
npm run changeset
```

1. Select `@zyfai/sdk`
2. Choose bump type:
   - **patch** — bug fixes, internal fixes with user-visible effect
   - **minor** — new methods/options, backwards compatible
   - **major** — breaking API changes
3. Write a short summary (becomes the changelog entry)
4. Commit the generated `.changeset/*.md` file with your PR

## After merge

Changesets accumulate on `main`. Merging a promotion PR into `release` with **Create a merge commit** automatically versions the batch, updates the changelog and npm lockfile, validates the SDK, commits the release files, and publishes to npm using `NPM_TOKEN`. No additional versioning PR is needed. See [`docs/RELEASING.md`](../docs/RELEASING.md).
