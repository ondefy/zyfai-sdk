#!/usr/bin/env bash
set -euo pipefail

npm run version-packages
# Changesets does not update the root npm lockfile version.
npm version "$(node -p 'require("./package.json").version')" --no-git-tag-version --ignore-scripts --allow-same-version
