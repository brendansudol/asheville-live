#!/bin/zsh
# Open the traffic preset chosen by this wall’s operator.
set -e
cd "${0:A:h}"
view="traffic"
if [[ -f "./Start Asheville Live.command" ]]; then
  exec /bin/zsh "./Start Asheville Live.command" --view "$view" "$@"
fi
exec /bin/zsh "./Open Hosted Wall.command" --view "$view" "$@"
