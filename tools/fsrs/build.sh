#!/bin/bash
set -eu
cd "$(dirname "$0")"
{
  echo '/* Vendored from ts-fsrs. Rebuild via tools/fsrs/build.sh.'
  cat node_modules/ts-fsrs/LICENSE
  echo '*/'
  # Remove the optional global Date prototype helpers. Scheduling uses local functions.
  sed '/^Date\.prototype\./,/^};$/d;/istanbul ignore next -- @preserve/d;/^\/\/# sourceMappingURL=/d;s/[[:blank:]]*$//' node_modules/ts-fsrs/dist/index.mjs
} > ../../web/fsrs.mjs
