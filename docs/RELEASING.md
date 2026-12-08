# Releasing @zyfai/sdk

Changesets collect release notes on `main`. Merging a promotion PR into `release` automatically versions, validates, commits, and publishes the accumulated changes. There is no second versioning PR.

## Contributor flow

Every PR targeting `main` must add a **new, non-empty changeset for `@zyfai/sdk`**, including docs, examples, tests, and CI work:

```bash
npm run changeset
```

- **patch**: bug fixes or maintenance
- **minor**: backwards-compatible features
- **major**: breaking changes

Describe the actual change and commit `.changeset/<unique-name>.md` on the feature branch with the implementation. Empty changesets, changesets without an SDK bump, and edits to an existing changeset do not satisfy CI. Do not manually bump versions or run `version-packages` on `main`.

The `CI / check` job enforces this for PRs into `main`; make it a required status check in the branch rules to block merges when it fails. Promotion PRs targeting `release` do not need an additional changeset.

## One-time setup

1. Add the repository Actions secret **`NPM_TOKEN`**. Use an npm granular access token with read/write **publish** access to `@zyfai/sdk` and bypass 2FA enabled for non-interactive publishing. A read-only or stage-only token cannot publish automatically. Rotate it before expiry.
2. The workflow uses the built-in `GITHUB_TOKEN` with `contents: write` to commit version files and push tags. Branch rules on `release` must allow these workflow writes.
3. Keep the existing `release` branch. Merge this automation into `main`, then promote it along with pending SDK changes.

As of December 2026, [npm documents that direct publishing with granular access tokens ends in January 2027](https://docs.npmjs.com/about-access-tokens/#direct-publishing-is-being-deprecated). This workflow implements the requested token flow. Before that deadline, migrate authentication to npm trusted publishing to retain automatic publication, or adopt staged publishing with maintainer approval.

## Publishing

1. Open a PR from `main` into `release` and review the accumulated changes.
2. Merge it with **Create a merge commit**. Do not squash or rebase promotion PRs.
3. The `Release` workflow checks out the latest `release` tip, runs `npm ci`, then `npm run version-packages` (`changeset version`). Changesets combines the pending entries into one SDK version bump at the highest requested level, writes `CHANGELOG.md`, and deletes the consumed changesets. The workflow also updates the npm lockfile version.
4. It runs `npm run check`, commits the generated files on `release`, and pushes that commit **before** publishing. A rejected push stops publication.
5. It runs `npm run release` (`changeset publish`) with `NPM_TOKEN`, then pushes the version tag. The public package uses npm's default `latest` dist-tag.

Closing an unmerged PR, merging into `main`, merging any head branch other than `main` into `release`, and direct pushes do not publish. The bot's release commit does not trigger another release. Releases share one concurrency group and running releases are never cancelled. Closely spaced promotions can be combined into one batch; queued runs check out the current tip and do not bump a batch twice.

### Branch history

Version commits and consumed changesets live on `release`; `main` remains the development branch. Preserve merge history on promotions: subsequent merges keep the version updates and changeset deletions already made on `release`, even though those files are still present on `main`. Squashing or rebasing loses that ancestry and can replay old changesets. The publishing workflow rejects a promotion whose original head is not an ancestor of `release`.

If a later promotion conflicts in `package.json`, `package-lock.json`, or `CHANGELOG.md`, retain the released version/history while applying the new dependency or metadata changes. Do not reset the release version to the older development version.

## Retrying a failed release

Use **Actions → Release → Run workflow → release**, or rerun the failed workflow after fixing its cause. Manual runs on other branches skip the publishing job.

- A failure before the version commit leaves changesets available for the retry.
- A failure after that commit reuses the saved version. With no pending changesets, versioning is a no-op; `changeset publish` skips versions already on npm. This prevents a second version bump when retrying a failed publish.
- A failure pushing the tag after a successful publish is recoverable: the retry recreates the missing tag without publishing another version.
- If another promotion advances `release` before the version commit can be pushed, the push fails before publication. The next run includes all pending changes from the current branch tip.

## Local verification

```bash
npm run check
npm run test:release
# On a disposable branch only:
npm run version-packages
npm version "$(node -p 'require("./package.json").version')" --no-git-tag-version --ignore-scripts --allow-same-version
npm publish --dry-run
```

The local release tests use disposable git repositories and the installed Changesets CLI; they never publish to npm.
