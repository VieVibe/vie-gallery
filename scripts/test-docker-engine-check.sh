#!/usr/bin/env bash
set -euo pipefail

script="$(dirname "$0")/../infra/check-docker-engine.sh"
docker() { printf '%s\n' "$TEST_DOCKER_VERSION"; }
export -f docker

for version in 28.0.0 29.8.2; do
  if ! TEST_DOCKER_VERSION="$version" bash "$script" >/dev/null 2>&1; then
    printf 'Expected Docker %s to be accepted\n' "$version" >&2
    exit 1
  fi
done

for version in 27.5.1 24.0.9 invalid ''; do
  if TEST_DOCKER_VERSION="$version" bash "$script" >/dev/null 2>&1; then
    printf 'Expected Docker %s to be rejected\n' "$version" >&2
    exit 1
  fi
done

echo 'Production Docker version checks passed.'
