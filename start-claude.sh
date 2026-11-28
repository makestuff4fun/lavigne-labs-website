#!/usr/bin/env bash
# Launch Claude Code for this project.
#
# The ACCOUNT POLICY lives in ~/projects/the-den/bin/claude-start.sh:
#   personal -> slot 4 (jtombarrett@gmail.com 1-year setup-token)
#   work     -> slot 1 (brian@humanarchive.ai, the work Team seat)
set -euo pipefail
cd "$(dirname "$0")"


exec "$HOME/projects/the-den/bin/claude-start.sh" personal --dangerously-load-development-channels server:den "$@"
