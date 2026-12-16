#!/bin/sh
# Start the quiz server.   ./start.sh [games/sample]
cd "$(dirname "$0")" || exit 1
exec node server.js "${1:-games/sample}"
