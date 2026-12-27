#!/bin/zsh
# Open an existing deployment in the one visible camera wall.
set -e
cd "${0:A:h}"
exec /bin/zsh "./Start Asheville Live.command" --hosted "$@"
