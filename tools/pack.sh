#!/bin/sh
# Packs everything the server needs into release/shared-<version>.tar.gz, with its checksum: the folder to unpack there.
# The same files always give the same package.
set -e
cd "$(dirname "$0")/.."; V=$(sed -n 's/.*"version": "\([0-9.]*\)".*/\1/p' package.json); [ -n "$V" ]; T=$(mktemp -d); mkdir -p release "$T/shared/app"
cp deploy/compose.yaml deploy/shared deploy/README.md "$T/shared/"; cp -r Dockerfile .dockerignore src "$T/shared/app/"
find "$T" -type f -exec chmod 644 {} +; chmod 755 "$T/shared/shared"
tar --sort=name --mtime='2026-01-01 00:00Z' --owner=0 --group=0 --numeric-owner --mode='u=rwX,go=rX' -cf - -C "$T" shared | gzip -9 -n > "release/shared-$V.tar.gz"; rm -r "$T"
cd release; sha256sum "shared-$V.tar.gz" | tee "shared-$V.tar.gz.sha256"
