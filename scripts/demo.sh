#!/usr/bin/env bash
# The paths through the deployed arena from the command line, on Stellar testnet, with 1 XLM rewards.
# Only a successful withdrawal is missing, because it needs a day of notice: see withdraw-proof.mjs.
# Makes and funds its own test accounts in .stellar/. Needs Node 22.18 or newer and the Stellar CLI 30.
set -euo pipefail
exec node "$(dirname "$0")/demo.mjs"
