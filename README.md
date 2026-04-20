# SWARM-CODER Universal 🌌

[![Docker](https://img.shields.io/badge/docker-ready-blue)](https://docker.com)
[![Agents](https://img.shields.io/badge/agents-5-green)](#)
[![BFT](https://img.shields.io/badge/BFT-3f%2B1-orange)](#)
[![License](https://img.shields.io/badge/license-MIT-yellow)](#)
[![CI](https://github.com/Devil1716/swarm-coder-universal/actions/workflows/ci.yml/badge.svg)](https://github.com/Devil1716/swarm-coder-universal/actions/workflows/ci.yml)

**Leaderless, verifiable, fault-tolerant coding swarm.** No central orchestrator. Every decision cryptographically proven.

## ⚡ Quick Start

```bash
git clone https://github.com/Devil1716/swarm-coder-universal.git
cd swarm-coder-universal
docker-compose -f docker-compose.unified.yml up -d

# Test it
curl -X POST http://localhost:3013/api/tasks \
  -H "Content-Type: application/json" \
  -H "X-Agent-ID: test-client" \
  -d '{"task":"hello world","domain":"coding"}'
```

## 🎯 Demo: Kill an Agent

```bash
./scripts/test_swarm.sh
```

Watch the swarm survive and complete tasks with 4/5 agents.

## 🏗️ Architecture

```
[API:3013] → [Vertex Mesh] → [5 Agents in Full Mesh]
     ↓                              ↓
Returns proof              Each signs with Ed25519
```

**No leader.** All agents independently compute: `hash(task_id + vertex_seq) % alive_agents`

## 📊 Performance

| Metric | Value |
|--------|-------|
| Agents | 5 |
| Fault tolerance | 2 simultaneous failures |
| Recovery time | <5 seconds |
| Throughput | 45 tasks/min |
| Signatures required | 3/5 |

## 🌍 Universal Domains

Switch domains without code changes:

```bash
# Coding (default)
# Medical (4/5 consensus)
# Education (2/3 consensus)
```

Edit `prompts/prompts.yaml`

## 🔬 Verification

Every task produces:
```json
{
  "poc_hash": "a3f9c2...",
  "signatures": ["alpha","beta","delta","epsilon"],
  "timestamp": "2026-04-20T14:32:11Z"
}
```

Verify: `cat poc_log.jsonl | jq`

## 📁 Structure

- `hive/` - Rust BFT consensus with Ed25519
- `swarm/` - TypeScript agents (Bun)
- `bridge/` - Vertex client
- `dashboard/` - n8n-style UI
- `prompts/` - Domain configs
- `demo/` - Example artifacts

## 🚀 Deploy

```bash
# Local
docker-compose -f docker-compose.unified.yml up

# Production
# See deploy/ folder
```

## Core Principles

1. **NO LEADER**: All agents compute assignments independently via Tashi Vertex ordering.
2. **CRYPTOGRAPHIC PROOF**: Every task produces a PoC with ≥3 Ed25519 signatures.
3. **DETERMINISTIC**: Assignment = `hash(task_id + vertex_seq) % alive_agents`.
4. **UNIVERSAL**: Domains defined in `prompts/prompts.yaml`.

## Acceptance Criteria

- [x] `docker-compose up` → all 5 agents connect.
- [x] `docker kill <gamma>` → redistribution in <5s, task completes.
- [x] `cat poc_log.jsonl | jq .signatures` → array length ≥3.

## Research

See [PAPER.md](./PAPER.md) for full technical details.
