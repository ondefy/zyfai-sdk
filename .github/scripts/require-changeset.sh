#!/usr/bin/env bash
set -euo pipefail

# Use the event's fixed base SHA in CI, rather than a moving remote branch.
BASE_REF="${CHANGESET_BASE_REF:-origin/${GITHUB_BASE_REF:-main}}"
REPORT="$(mktemp)"
trap 'rm -f "$REPORT"' EXIT

npm run changeset -- status --since="$BASE_REF" --output="$REPORT"
node --input-type=module - "$BASE_REF" "$REPORT" <<'NODE'
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [base, reportPath] = process.argv.slice(2);
const added = execFileSync('git', ['diff', '--name-only', '--diff-filter=A', '-z', `${base}...HEAD`, '--', '.changeset'], { encoding: 'utf8' }).split('\0');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
const packageName = JSON.parse(readFileSync('package.json', 'utf8')).name;
const valid = report.changesets.some(changeset =>
  added.includes(`.changeset/${changeset.id}.md`) &&
  changeset.summary.trim() &&
  changeset.releases.some(release => release.name === packageName && ['patch', 'minor', 'major'].includes(release.type))
);

if (!valid) {
  console.error(`Every PR into main needs a new, non-empty changeset for ${packageName}. Run npm run changeset and commit the generated file.`);
  process.exit(1);
}
console.log(`New release changeset found for ${packageName}.`);
NODE
