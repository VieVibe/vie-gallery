#!/usr/bin/env bash
# Local integration smoke with generated certificate and a fake upstream. Never accesses production.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
container=""
upstream=""
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null || true; fi
  if [[ -n "$upstream" ]]; then kill "$upstream" 2>/dev/null || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT

for app in gallery-admin gallery-viewer; do
  test -f "$repo/apps/$app/dist/index.html"
  if find "$repo/apps/$app/dist/assets" -maxdepth 1 -type f | grep -Eq '/(legacy-|OverviewView-|GalleryWorkspaceView-|AlbumEntry-|albumEntry-|VisitorShareModal-)'; then
    echo "Legacy application assets present in the release build ($app)" >&2
    exit 1
  fi
done
if [[ -z "$(find "$repo/apps/gallery-viewer/dist/assets" -maxdepth 1 -type f -name 'WingEditor-*.js' -print -quit)" ]]; then
  echo "Missing lazy wing editor in the public build" >&2
  exit 1
fi
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj '/CN=gallery.vie-vibe.cn' \
  -keyout "$tmp/privkey.pem" -out "$tmp/fullchain.pem" >/dev/null 2>&1
cp "$tmp/fullchain.pem" "$tmp/chain.pem"
# Shift only listener ports so this never binds a production service port.
sed -e 's/listen 80;/listen 127.0.0.1:16080;/' -e 's/listen 443 /listen 127.0.0.1:16443 /' "$repo/infra/nginx-prod-ssl.conf" > "$tmp/default.conf"
node -e 'require("node:http").createServer((req,res) => { res.writeHead(200,{"Content-Type":"text/plain"}).end("fixture " + req.method + " " + req.url) }).listen(8088, "127.0.0.1")' &
upstream=$!

image=nginx:1.28-alpine
args=(--network host
  -v "$tmp/default.conf:/etc/nginx/conf.d/default.conf:ro"
  -v "$tmp:/etc/letsencrypt/live/gallery.vie-vibe.cn:ro"
  -v "$repo/apps/gallery-admin/dist:/home/ubuntu/vie-gallery/admin:ro"
  -v "$repo/apps/gallery-viewer/dist:/home/ubuntu/vie-gallery/viewer:ro")
docker run --rm "${args[@]}" "$image" nginx -t
container="$(docker run -d "${args[@]}" "$image")"
tls=(--silent --show-error --insecure --noproxy '*' --resolve gallery.vie-vibe.cn:16443:127.0.0.1)
https=https://gallery.vie-vibe.cn:16443
status() { curl "${tls[@]}" -o "$tmp/body" -w '%{http_code}' "$https$1"; }
for i in {1..20}; do if curl "${tls[@]}" -f "$https/g/art/memory" >/dev/null 2>&1; then break; fi; sleep 1; done

expect_status() {
  actual="$(status "$1")"
  if [[ "$actual" != "$2" ]]; then echo "Expected $2 on $1 but got $actual" >&2; exit 1; fi
}
expect_status / 302
curl "${tls[@]}" -D "$tmp/headers" -o /dev/null "$https/"
tr -d '\r' < "$tmp/headers" | grep -Eiq '^Location: (https://[^/]+)?/g/art/memory$'
expect_status /g/art/memory 200
cmp "$tmp/body" "$repo/apps/gallery-viewer/dist/index.html"
expect_status /app/private-space 200
cmp "$tmp/body" "$repo/apps/gallery-admin/dist/index.html"
for path in /app /app/ /app/members /app/galleries/fixture /app/index.html /g/ /g/fixture /s/fixture /site/fixture /oss/fixture /api/public/g/fixture /api/galleries /api/auth/register /api/auth/reset-password; do
  expect_status "$path" 410
done
for path in /api/auth/csrf /api/auth/login /api/auth/logout /api/me /api/private-space/access /api/private-space/files /api/private-space/uploads /api/private-space/uploads/f/complete /api/private-space/files/f/download /api/private-space/files/f/preview /api/private-space/exports /api/private-space/exports/t; do
  expect_status "$path" 200
  grep -Fxq "fixture GET $path" "$tmp/body"
done
expect_status /api/private-space/unrecognized 410
expect_status /app/assets/nonexistent.js 404
expect_status /g/assets/nonexistent.js 404
test "$(curl --silent --show-error --noproxy '*' --resolve gallery.vie-vibe.cn:16080:127.0.0.1 -o /dev/null -w '%{http_code}' http://gallery.vie-vibe.cn:16080/g/fixture)" = 301
echo 'Production edge: artwork, private archive, API allowlist, 410 and HTTP redirect verified'
