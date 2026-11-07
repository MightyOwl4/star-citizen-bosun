#!/usr/bin/env bash
set -euo pipefail

# bin/build-win.sh — package the Bosun desktop app as a one-file
# Windows executable with PyInstaller.
#
# HOST-RUN EXCEPTION (repo-root CLAUDE.md): a Windows exe can only be
# built on Windows, so this runs on the host via uv, like `make dev`.
#
# Usage: ./bin/build-win.sh [VERSION]     e.g. ./bin/build-win.sh 0.1.0

SOURCE="${BASH_SOURCE[0]}"
SCRIPT_DIR="$(cd "$(dirname "$SOURCE")" >/dev/null 2>&1 && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." >/dev/null 2>&1 && pwd)"

BUILD_ROOT="${ROOT_DIR}/build/win"
DIST_DIR="${BUILD_ROOT}/dist"

if ! command -v uv >/dev/null 2>&1; then
  echo "[build-win] error: uv not found on host" >&2
  exit 1
fi

VERSION="${1:-dev}"
echo "[build-win] Stamping version: ${VERSION}"
cat > "${ROOT_DIR}/src/bosun/_version.py" <<PYVER
"""Overwritten by bin/build-win.sh before PyInstaller runs."""

__version__ = "${VERSION}"
PYVER

rm -rf "${BUILD_ROOT}"
mkdir -p "${DIST_DIR}"

# --add-data separator: ";" on Windows, ":" elsewhere
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) PATHSEP=";" ;; *) PATHSEP=":" ;; esac

# MSYS paths don't survive into Windows Python — convert them
ASSETS_SRC="${ROOT_DIR}/assets"
if command -v cygpath >/dev/null 2>&1; then
  ASSETS_SRC="$(cygpath -w "${ASSETS_SRC}")"
fi

echo "[build-win] Running PyInstaller"
cd "${ROOT_DIR}"
# PyInstaller is pinned (security audit 2026-11-04, L12): a floating
# `--with pyinstaller` would let a hijacked PyPI release into the
# signed-nothing exe we ship. Bump deliberately, with the release notes.
uv run --with "pyinstaller==6.22.3" pyinstaller \
  --onefile \
  --windowed \
  --name bosun \
  --distpath "${DIST_DIR}" \
  --workpath "${BUILD_ROOT}/build" \
  --specpath "${BUILD_ROOT}/spec" \
  --collect-all rapidocr_onnxruntime \
  --add-data "${ASSETS_SRC}${PATHSEP}assets" \
  src/bosun/__main__.py

echo "[build-win] Done. Artifact: ${DIST_DIR}/bosun.exe"
