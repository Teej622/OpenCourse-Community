#!/usr/bin/env bash
set -euo pipefail
test -n "$TOKEN" || { echo "::error::Configure DOCKERHUB_TOKEN in GitHub Actions secrets"; exit 1; }
export DOCKER_CONFIG="$(mktemp -d)"
trap 'docker logout >/dev/null 2>&1 || true' EXIT
printf '%s' "$TOKEN" | docker login --username teej622 --password-stdin
refs=()
for arch in X64 ARM64; do
  docker load -i "$arch.tar.gz"
  expected=amd64
  if [[ $arch == ARM64 ]]; then expected=arm64; fi
  test "$(docker image inspect "opencourse:smoke-$arch" --format '{{.Architecture}}')" = "$expected"
  test "$(docker image inspect "opencourse:smoke-$arch" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')" = "$REVISION"
  ref="$IMAGE:$VERSION-$expected"
  docker tag "opencourse:smoke-$arch" "$ref"
  docker push "$ref"
  refs+=("$ref")
done
tags=(-t "$IMAGE:$VERSION" -t "$IMAGE:$CHANNEL")
# Initialize both channels on the first stable release only.
if [[ "$VERSION" == 0.0.1 ]]; then tags+=(-t "$IMAGE:beta"); fi
docker buildx imagetools create "${tags[@]}" "${refs[@]}"
docker buildx imagetools inspect "$IMAGE:$VERSION"
docker buildx imagetools inspect "$IMAGE:$CHANNEL"
