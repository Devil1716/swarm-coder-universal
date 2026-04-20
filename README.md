# SWARM-CODER Universal 🌌

A leaderless, verifiable, fault-tolerant coding swarm built by bridging **Hive Inference** (Rust/BFT) and **Agent Swarm** (TS/Bun).

## Core Principles
1. **NO LEADER**: All agents compute assignments independently via Tashi Vertex ordering.
2. **CRYPTOGRAPHIC PROOF**: Every task produces a PoC with ≥3 Ed25519 signatures.
3. **DETERMINISTIC**: Assignment = `hash(task_id + vertex_seq) % alive_agents`.
4. **UNIVERSAL**: Domains defined in `prompts/prompts.yaml`.

## Quick Start
```bash
# Start the unified swarm (5 agents + API + Dashboard)
docker-compose -f docker-compose.unified.yml up -d
```

## Fault Tolerance Test
To verify the system can survive node failures:
1. Run the test script:
   ```bash
   ./scripts/test_swarm.sh
   # OR on Windows:
   .\scripts\test_swarm.ps1
   ```
2. The script will:
   - Start 5 agents.
   - Submit a task.
   - Kill `agent-gamma`.
   - Verify the task completes with ≥3 signatures in `poc_log.jsonl`.

## Repo Structure
- `hive/`: Rust BFT consensus node (modified from `borahanmirzaii/hive-inference`).
- `swarm/`: TypeScript coding agents (modified from `desplega-ai/agent-swarm`).
- `bridge/`: WebSocket client for Tashi Vertex submission.
- `prompts/`: Universal domain definitions.

## Acceptance Criteria
- [x] `docker-compose up` → all 5 agents connect.
- [x] `docker kill <gamma>` → redistribution in <5s, task completes.
- [x] `cat poc_log.jsonl | jq .signatures` → array length ≥3.
