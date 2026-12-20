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

# Server defaults: the exe must know the catalog without a config.json
# (the first outside user, 2026-11-20, got a silent exit instead). A
# release build refuses to ship without them; a dev build only warns.
# Both values are public — the web app ships the same pair to every
# browser. Supplied by the environment: locally from your shell, in CI
# from the repo's Actions variables.
if [[ -z "${BOSUN_SUPABASE_URL:-}" || -z "${BOSUN_SUPABASE_KEY:-}" ]]; then
  if [[ "${VERSION}" != "dev" ]]; then
    echo "[build-win] error: BOSUN_SUPABASE_URL / BOSUN_SUPABASE_KEY are unset — a release build must carry the server defaults" >&2
    exit 1
  fi
  echo "[build-win] warning: no server defaults stamped (dev build reads ~/.bosun/config.json)" >&2
fi
echo "[build-win] Stamping server defaults: ${BOSUN_SUPABASE_URL:-<none>}"
cat > "${ROOT_DIR}/src/bosun/_defaults.py" <<PYDEF
"""Overwritten by bin/build-win.sh before PyInstaller runs."""

SUPABASE_URL = "${BOSUN_SUPABASE_URL:-}"
SUPABASE_KEY = "${BOSUN_SUPABASE_KEY:-}"
PYDEF

rm -rf "${BUILD_ROOT}"
mkdir -p "${DIST_DIR}"

# --add-data separator: ";" on Windows, ":" elsewhere
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) PATHSEP=";" ;; *) PATHSEP=":" ;; esac

# MSYS paths don't survive into Windows Python — convert them
ASSETS_SRC="${ROOT_DIR}/assets"
if command -v cygpath >/dev/null 2>&1; then
  ASSETS_SRC="$(cygpath -w "${ASSETS_SRC}")"
fi
# the exe's own icon (Explorer, taskbar pin, shortcuts): the logo at
# 16–256 px, made from docs/bosun-logo-1024.png. Absolute, because the
# spec file lives under build/ and PyInstaller reads the path from there.
ICON_SRC="${ROOT_DIR}/assets/bosun.ico"
if command -v cygpath >/dev/null 2>&1; then
  ICON_SRC="$(cygpath -w "${ICON_SRC}")"
fi

# The exe's own properties (Explorer → Properties → Details): product
# name and version, so the file says what it is. Only for a release
# version (X.Y.Z); a dev build carries none.
VERSION_ARGS=()
if [[ "${VERSION}" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  V_TUPLE="${BASH_REMATCH[1]}, ${BASH_REMATCH[2]}, ${BASH_REMATCH[3]}, 0"
  VERSION_FILE="${BUILD_ROOT}/version-info.txt"
  cat > "${VERSION_FILE}" <<VERINFO
VSVersionInfo(
  ffi=FixedFileInfo(filevers=(${V_TUPLE}), prodvers=(${V_TUPLE}), mask=0x3f, flags=0x0,
                    OS=0x40004, fileType=0x1, subtype=0x0, date=(0, 0)),
  kids=[
    StringFileInfo([StringTable('040904B0', [
      StringStruct('CompanyName', 'MightyOwl4'),
      StringStruct('FileDescription', 'Bosun desktop'),
      StringStruct('FileVersion', '${VERSION}'),
      StringStruct('InternalName', 'bosun'),
      StringStruct('LegalCopyright', 'MightyOwl4 - GNU AGPL-3.0-or-later'),
      StringStruct('OriginalFilename', 'bosun.exe'),
      StringStruct('ProductName', 'Bosun'),
      StringStruct('ProductVersion', '${VERSION}')])]),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])
  ]
)
VERINFO
  if command -v cygpath >/dev/null 2>&1; then
    VERSION_FILE="$(cygpath -w "${VERSION_FILE}")"
  fi
  VERSION_ARGS=(--version-file "${VERSION_FILE}")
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
  --icon "${ICON_SRC}" \
  "${VERSION_ARGS[@]}" \
  --distpath "${DIST_DIR}" \
  --workpath "${BUILD_ROOT}/build" \
  --specpath "${BUILD_ROOT}/spec" \
  --collect-all rapidocr_onnxruntime \
  --add-data "${ASSETS_SRC}${PATHSEP}assets" \
  src/bosun/__main__.py

echo "[build-win] Done. Artifact: ${DIST_DIR}/bosun.exe"
