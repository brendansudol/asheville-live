#!/bin/zsh
# One foreground window. This script never deploys the app.
set -e
unsetopt bg_nice
cd "${0:A:h}"
export NEXT_TELEMETRY_DISABLED=1

# The default mode runs a private, loopback-only Next.js server.
# It never joins an older running wall or opens the user's usual Chrome profile.
function asheville_has_node() {
  command -v npm >/dev/null && command -v node >/dev/null &&
    node -e 'process.exit(process.versions.node.startsWith("26.") ? 0 : 1)'
}
if ! asheville_has_node; then
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
  if ! asheville_has_node && command -v mise >/dev/null && node_home=$(mise where node@26 2>/dev/null); then
    export PATH="$node_home/bin:$PATH"
  fi
  if ! asheville_has_node && [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
    source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
    nvm use --silent 26 || true
  fi
fi
if ! asheville_has_node; then
  echo "Install Node.js 26.x with npm, then open this file again."
  exit 1
fi
if [[ ! -x node_modules/.bin/next || package-lock.json -nt node_modules/.package-lock.json ]]; then
  echo "Installing the app’s dependencies from the lockfile…"
  npm ci --no-fund --no-audit
fi
for option in "$@"; do
  if [[ "$option" == "--hosted" || "$option" == "--site" || "$option" == --site=* ]]; then
    echo "Opening the hosted wall. Keep this Terminal window open while viewing."
    exec npm run window -- "$@"
  fi
done
if ! cmp -s .next/BUILD_ID .next/AVL_VIEWER_BUILD || [[ ! -f .next/BUILD_ID || package-lock.json -nt .next/BUILD_ID || package.json -nt .next/BUILD_ID || next.config.ts -nt .next/BUILD_ID ]] || \
  [[ -n "$(find src public -type f -newer .next/BUILD_ID -print -quit)" ]]; then
  echo "Building Asheville Live…"
  npm run build:viewer
fi
echo "Keep this Terminal window open. Close the wall window to quit."
exec npm run window -- "$@"
