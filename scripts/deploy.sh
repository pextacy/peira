#!/usr/bin/env bash
# Builds everything and puts a new arena on Stellar testnet. Then opens a bounty for each example,
# breaks the ones with a planted bug, and opens a second set that stays open.
# Writes deployments/testnet.json. Needs Rust, Node 20 or newer, and the Stellar CLI 30.
#
#   scripts/deploy.sh          refuses if there is a deployment already
#   scripts/deploy.sh --new    replaces it in the record; the old arena stays on the network
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -f deployments/testnet.json && "${1:-}" != "--new" ]]; then
  echo "deployments/testnet.json exists. To deploy a new arena anyway: scripts/deploy.sh --new" >&2
  exit 1
fi

stellar=.tools/stellar
[[ -x $stellar ]] || stellar=stellar
"$stellar" contract build --locked
node scripts/deploy.mjs
