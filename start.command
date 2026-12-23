#!/bin/bash
# Double-click this on a Mac. It starts the simulator and opens it in your browser. Close the window to stop it.
cd "$(dirname "$0")" || exit 1
NODE="$(command -v node || ls -d /opt/homebrew/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1)"
if [ -z "$NODE" ]; then echo "This needs Node 22.13 or newer. Get it from https://nodejs.org, then double-click again."; read -r -p "Press Return to close."; exit 1; fi
"$NODE" server/server.js --open || read -r -p "Press Return to close."
