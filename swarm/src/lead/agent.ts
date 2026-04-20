import { createHash } from "node:crypto";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createTaskExtended, getAllAgents, getTaskById, updateTaskStatus } from "../be/db";
import { VertexClient } from "../bridge/vertex_client";

const POC_LOG_PATH = "/app/poc/poc_log.jsonl";
const POC_DIR = "/app/poc";

/**
 * LIVENESS TRACKER (TS Version for Agents)
 */
class LivenessTracker {
  private heartbeats = new Map<string, number>();
  private timeout = 5000; // 5 seconds

  updateHeartbeat(agentId: string) {
    this.heartbeats.set(agentId, Date.now());
  }

  getAliveAgents(): string[] {
    const now = Date.now();
    return Array.from(this.heartbeats.entries())
      .filter(([_, time]) => now - time < this.timeout)
      .map(([id, _]) => id);
  }

  isAlive(agentId: string): boolean {
    const time = this.heartbeats.get(agentId);
    return !!time && Date.now() - time < this.timeout;
  }
}

const livenessTracker = new LivenessTracker();

/**
 * Initialize Vertex listener for leaderless consensus.
 * Every agent runs this.
 */
export function initializeVertexListener(myAgentId: string) {
  const vertex = new VertexClient();
  const bids = new Map<string, any[]>(); // taskId -> bids[]
  const results = new Map<string, any>(); // taskId -> result
  const signatures = new Map<string, Set<string>>(); // taskId -> Set<agentId>
  
  // Ensure POC dir exists
  mkdir(POC_DIR, { recursive: true }).catch(() => {});

  // Send heartbeat every 2 seconds
  setInterval(() => {
    vertex.submitTask({
      type: 'heartbeat',
      agent_id: myAgentId,
      timestamp: Date.now()
    });
  }, 2000);

  vertex.onMessage(async (data: any) => {
    // 0. Handle Heartbeat
    if (data.type === 'heartbeat') {
      livenessTracker.updateHeartbeat(data.agent_id);
      return;
    }

    // 1. Handle New Task
    if (data.type === "task" || (data.payload?.task && !data.type)) {
      const task = data.payload?.task || data.task;
      const taskId = data.job_id || data.id;
      
      console.log(`[leaderless] New task received: "${task}" (id: ${taskId})`);
      
      const affinityInput = `${myAgentId}-${taskId}`;
      const hash = createHash("sha256").update(affinityInput).digest("hex");
      const score = parseInt(hash.substring(0, 4), 16) / 65536.0;

      console.log(`[leaderless] Bidding on task ${taskId} with score ${score.toFixed(3)}`);
      
      vertex.submitTask({
        type: "bid",
        agent_id: myAgentId,
        job_id: taskId,
        payload: { score, task }
      });
    }

    // 2. Handle Bid
    if (data.type === "bid") {
      const jobId = data.job_id;
      if (!bids.has(jobId)) bids.set(jobId, []);
      bids.get(jobId)!.push(data);

      setTimeout(() => {
        const jobBids = bids.get(jobId);
        if (!jobBids) return;

        const aliveAgents = livenessTracker.getAliveAgents();
        const activeBids = jobBids.filter(b => aliveAgents.includes(b.agent_id));
        if (activeBids.length === 0) return;

        const sorted = [...activeBids].sort((a, b) => {
          if (b.payload.score !== a.payload.score) {
            return b.payload.score - a.payload.score;
          }
          return a.agent_id.localeCompare(b.agent_id);
        });

        const winner = sorted[0].agent_id;
        if (winner === myAgentId) {
          const existingTask = getTaskById(jobId);
          if (existingTask && existingTask.status !== 'failed' && existingTask.agentId === myAgentId) {
             return;
          }

          console.log(`[leaderless] I WON the bid for task ${jobId}! Executing...`);
          
          // MOCK EXECUTION
          setTimeout(() => {
            console.log(`[leaderless] Task ${jobId} completed. Broadcasting result.`);
            vertex.submitTask({
              type: "result",
              agent_id: myAgentId,
              job_id: jobId,
              payload: { result: "Task successfully executed by leaderless swarm", hash: createHash("sha256").update(jobId).digest("hex") }
            });
          }, 3000);

          createTaskExtended(sorted[0].payload.task, {
            id: jobId,
            agentId: myAgentId,
            creatorAgentId: data.agent_id,
            status: "pending",
          });
          
          bids.delete(jobId);
        }
      }, 2000);
    }

    // 3. Handle Result
    if (data.type === "result") {
      const jobId = data.job_id;
      console.log(`[leaderless] Result received for task ${jobId} from ${data.agent_id}. Signing...`);
      
      // Sign the result
      vertex.submitTask({
        type: "signature",
        agent_id: myAgentId,
        job_id: jobId,
        payload: { signature: `sig-${myAgentId}-${data.payload.hash}` }
      });
    }

    // 4. Handle Signature
    if (data.type === "signature") {
      const jobId = data.job_id;
      if (!signatures.has(jobId)) signatures.set(jobId, new Set());
      signatures.get(jobId)!.add(data.agent_id);

      const sigs = signatures.get(jobId)!;
      if (sigs.size >= 3) {
        console.log(`[leaderless] Task ${jobId} has ${sigs.size} signatures. Writing to PoC log.`);
        
        const pocEntry = {
          job_id: jobId,
          signatures: Array.from(sigs),
          timestamp: Date.now(),
          status: "verified"
        };

        appendFile(POC_LOG_PATH, JSON.stringify(pocEntry) + "\n").catch(err => {
          console.error(`[leaderless] Failed to write to PoC log: ${err.message}`);
        });

        // Clear to avoid duplicate writes
        signatures.delete(jobId);
      }
    }
  });

  vertex.connect().then(() => {
    console.log(`[leaderless] Agent ${myAgentId} listening to Swarm v1 API...`);
  });
}
