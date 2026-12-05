#!/bin/bash
# Frictionless E2E launch helper.
#
# On machines where $HOME/pwlibs exists (with
#   $HOME/pwlibs/usr/lib/x86_64-linux-gnu  and  $HOME/pwlibs/fonts.conf),
# automatically export LD_LIBRARY_PATH / FONTCONFIG_FILE so Playwright's
# bundled Chromium can load its shared libraries (e.g. libglib-2.0.so.0).
#
# On machines without $HOME/pwlibs (e.g. GitHub Actions ubuntu-latest, which
# installs system libs via `npx playwright install --with-deps chromium`), fall
# back cleanly to a plain `playwright test` invocation — never break standard
# Playwright runs.
#
# Usage: npm run test:e2e   (or: bash scripts/with-pwlibs.sh playwright test)

set -euo pipefail

PWLIBS_LIB_DIR="$HOME/pwlibs/usr/lib/x86_64-linux-gnu"
PWLIBS_FONT_CONF="$HOME/pwlibs/fonts.conf"

if [ -d "$PWLIBS_LIB_DIR" ] && [ -f "$PWLIBS_FONT_CONF" ]; then
  export LD_LIBRARY_PATH="$PWLIBS_LIB_DIR${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  export FONTCONFIG_FILE="$PWLIBS_FONT_CONF"
  echo "[\u2713] pwlibs detected: LD_LIBRARY_PATH=$PWLIBS_LIB_DIR  FONTCONFIG_FILE=$PWLIBS_FONT_CONF" >&2
else
  echo "[\u2713] no \$HOME/pwlibs; running Playwright with system libraries" >&2
fi

# The caller may pass 'playwright test' or just 'test'. Normalise to npx playwright <args>.
ARGS=("$@")
# Drop a leading 'playwright' token if present (e.g. 'playwright test').
if [ "${#ARGS[@]}" -ge 1 ] && [ "${ARGS[0]}" = "playwright" ]; then
  ARGS=("${ARGS[@]:1}")
fi
if [ "${#ARGS[@]}" -eq 0 ]; then
  echo "usage: bash scripts/with-pwlibs.sh playwright test" >&2
  exit 2
fi
exec npx playwright "${ARGS[@]}"
