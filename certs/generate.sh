#!/bin/sh
# Self-signed cert for the local nginx-proxy — one key pair carrying
# both hosts (and the wildcard) in the SAN, written under both names
# because nginx-proxy picks certs by VIRTUAL_HOST filename.
set -e
cd "$(dirname "$0")"
dir="$(pwd -W 2>/dev/null || pwd)"
MSYS_NO_PATHCONV=1 docker run --rm -v "$dir:/certs" -w /certs alpine/openssl \
  req -x509 -newkey rsa:2048 -nodes -days 825 \
  -keyout bosun.localhost.key -out bosun.localhost.crt \
  -subj "/CN=bosun.localhost" \
  -addext "subjectAltName=DNS:bosun.localhost,DNS:admin.bosun.localhost,DNS:*.bosun.localhost"
cp bosun.localhost.crt admin.bosun.localhost.crt
cp bosun.localhost.key admin.bosun.localhost.key
echo "wrote bosun.localhost + admin.bosun.localhost cert pairs"
