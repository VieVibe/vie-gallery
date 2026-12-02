#!/usr/bin/env bash
set -euo pipefail

version="$(docker version --format '{{.Server.Version}}')" || {
  echo 'ERROR: Cannot determine Docker Engine version.' >&2
  exit 1
}
major="${version%%.*}"
case "$major" in
  ''|*[!0-9]*) echo "ERROR: Invalid Docker Engine version: $version" >&2; exit 1 ;;
esac
if [ "$major" -lt 28 ]; then
  echo "ERROR: Production requires Docker Engine 28 or later; $version does not reliably isolate localhost ports." >&2
  exit 1
fi
