#!/usr/bin/env bash
set -euo pipefail
version=${RELEASE_TAG#v}
core='(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)'
if [[ $PREVIEW == true && $version =~ ^${core}-(beta|rc)\.[1-9][0-9]*$ ]]; then
  channel=beta
elif [[ $PREVIEW == false && $version =~ ^${core}$ ]]; then
  channel=latest
else
  echo "Release tag and prerelease status must agree" >&2
  exit 1
fi
printf 'VERSION=%s\nCHANNEL=%s\n' "$version" "$channel"
