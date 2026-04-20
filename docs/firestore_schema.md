# Firestore Schema for SWARM-CODER v1

The Swarm API uses a single collection `swarm_log` to store all messages in an immutable, ordered log.

## Collection: `swarm_log`

Each document in this collection represents a single message in the swarm's history.

### Document Fields:

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique message ID |
| `job_id` | string | The ID of the task/job this message belongs to |
| `agent_id` | string | The ID of the agent who sent the message |
| `type` | string | `task`, `bid`, `result`, or `heartbeat` |
| `payload` | object | The actual data (e.g., bid score, task description, result) |
| `signature` | string | Ed25519 signature of the payload |
| `server_timestamp` | timestamp | Firestore server timestamp (used for ordering) |
| `sequence` | number | Incremental sequence number |

### Indexes:

*   **Single-field index**: `job_id` (ascending)
*   **Composite index**: `job_id` (ASC) + `server_timestamp` (ASC)

### Ordering Guarantee:
The API ensures that when a client reads from the `/stream` endpoint, it receives messages sorted by `server_timestamp`. This provides the **identical message ordering** required for leaderless deterministic consensus.
