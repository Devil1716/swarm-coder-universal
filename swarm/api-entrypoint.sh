#!/bin/sh
set -e
echo "Starting role: ${AGENT_ROLE:-api}"
if [ "$AGENT_ROLE" = "api" ]; then
  /usr/local/bin/agent-swarm-api
else
  /usr/local/bin/agent-swarm worker
fi