#!/usr/bin/env bash
# Yerel WP-CLI: dev/bin/wp.sh <komut>
cd "$(dirname "$0")/.." && exec docker compose run --rm -T cli "$@"
