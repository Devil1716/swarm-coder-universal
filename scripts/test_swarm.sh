#!/bin/bash
# test_swarm.sh — Fault Tolerance & Proof Verification

set -e

echo "🚀 Starting SWARM-CODER Universal..."
docker-compose -f docker-compose.unified.yml up -d

echo "⏳ Waiting for agents to connect (10s)..."
sleep 10

echo "📝 Submitting test task: 'Analyze the performance of leaderless consensus'..."
# Use curl to submit a task to the Swarm API which will bridge to Vertex
curl -X POST http://localhost:3013/api/tasks \
  -H "Content-Type: application/json" \
  -H "X-Agent-ID: test-client" \
  -d '{
    "task": "Analyze the performance of leaderless consensus",
    "taskType": "coding",
    "priority": "high"
  }'

echo "⚡ Killing agent-gamma to test fault tolerance..."
docker kill swarm-coder-universal_agent-gamma_1 || docker kill agent-gamma

echo "⏳ Waiting for redistribution and completion (15s)..."
sleep 15

echo "🔍 Verifying Proof of Coordination in poc_log.jsonl..."
if [ -f "poc_log.jsonl" ]; then
    SIG_COUNT=$(tail -n 1 poc_log.jsonl | jq '.signatures | length')
    echo "✅ Signatures found: $SIG_COUNT"
    
    if [ "$SIG_COUNT" -ge 3 ]; then
        echo "🌟 PASS: Task completed with $SIG_COUNT signatures despite node failure."
    else
        echo "❌ FAIL: Insufficient signatures ($SIG_COUNT). Expected >= 3."
        exit 1
    fi
else
    echo "❌ FAIL: poc_log.jsonl not found."
    exit 1
fi

echo "🧹 Cleaning up..."
docker-compose -f docker-compose.unified.yml down
