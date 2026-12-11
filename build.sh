#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
mkdir -p dist
for app in apps/*; do
  (cd "$app"
   if [[ ! -x node_modules/.bin/rapp ]]; then npm ci; fi
   name=$(basename "$app")
   npm run check
   npm run build -- --output "build/$name.rpk"
   node_modules/.bin/rapp verify "build/$name.rpk"
   cp "build/$name.rpk" "$root/dist/$name.rpk"
  )
done
