#!/usr/bin/env bash
# Publish only compiled browser assets, with no server, environment or private files.
set -eo pipefail
VITE_STATIC=1 npm run build
mkdir -p .work
touch dist/web/.nojekyll
index="$PWD/.work/pages.index"
export GIT_INDEX_FILE="$index"
export GIT_DIR="$PWD/.git"
export GIT_WORK_TREE="$PWD/dist/web"
git read-tree --empty
(cd dist/web && git add -f -- .)
tree=$(git write-tree)
remote=$(git ls-remote --heads origin refs/heads/gh-pages | cut -f1)
parent=()
if [[ -n "$remote" ]]; then
  git fetch origin gh-pages
  parent=(-p "$remote")
fi
commit=$(git commit-tree "$tree" "${parent[@]}" -m "Publish Failure Lens $(git rev-parse --short HEAD)")
git push origin "$commit:refs/heads/gh-pages"
