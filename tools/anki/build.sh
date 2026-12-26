#!/bin/bash
set -eu
cd "$(dirname "$0")"
out=../../web
for package in sql.js fzstd; do
  (echo '/*'; cat node_modules/$package/LICENSE; echo '*/') > "$out/$package.mjs"
done
echo "var module" >> "$out/sql.js.mjs"
cat node_modules/sql.js/dist/sql-asm.js >> "$out/sql.js.mjs"
echo 'export default initSqlJs' >> "$out/sql.js.mjs"
sed 's/ws > 2145386496/ws > 32000000 || fss > 32000000/' node_modules/fzstd/esm/index.mjs >> "$out/fzstd.mjs"
