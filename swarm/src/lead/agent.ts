import { createHash } from "node:crypto";
import { createTaskExtended, getAllAgents, getTaskById } from "../be/db";
import { VertexClient } from "../../../bridge/vertex_client";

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
    if (data.type === "task" || (data.task && !data.type)) {
      const task = data.task;
      const taskId = data.id || data.job_id;
      
      console.log(`[leaderless] New task received: "${task}" (id: ${taskId})`);
      
      // Calculate my score (deterministic affinity-based scoring)
      const affinityInput = `${myAgentId}-${taskId}`;
      const hash = createHash("sha256").update(affinityInput).digest("hex");
      const score = parseInt(hash.substring(0, 4), 16) / 65536.0;

      console.log(`[leaderless] Bidding on task ${taskId} with score ${score.toFixed(3)}`);
      
      // Post bid to shared API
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

      // Check if we have enough bids to decide
      setTimeout(() => {
        const jobBids = bids.get(jobId);
        if (!jobBids) return;

        // Get CURRENT alive agents
        const aliveAgents = livenessTracker.getAliveAgents();
        
        // Filter bids to only include alive agents
        const activeBids = jobBids.filter(b => aliveAgents.includes(b.agent_id));
        if (activeBids.length === 0) return;

        // Sort bids by score descending, then agent_id for stability
        const sorted = [...activeBids].sort((a, b) => {
          if (b.payload.score !== a.payload.score) {
            return b.payload.score - a.payload.score;
          }
          return a.agent_id.localeCompare(b.agent_id);
        });

        const winner = sorted[0].agent_id;
        if (winner === myAgentId) {
          // Check if already assigned/running
          const existingTask = getTaskById(jobId);
          if (existingTask && existingTask.status !== 'failed' && existingTask.agentId === myAgentId) {
             return;
          }

          console.log(`[leaderless] I WON the bid for task ${jobId}! Executing...`);
          createTaskExtended(sorted[0].payload.task, {
            id: jobId,
            agentId: myAgentId,
            creatorAgentId: data.agent_id,
            status: "pending",
          });
          
          bids.delete(jobId);
        } else {
          // Reassignment check: if the winner is dead, we re-evaluate in the next heartbeat cycle
          if (!livenessTracker.isAlive(winner)) {
             console.log(`[leaderless] Winner ${winner} for task ${jobId} is dead. Triggering reassignment...`);
             // The next heartbeat/message will trigger this again with updated alive set
          }
        }
      }, 2000);
    }
  });

  vertex.connect().then(() => {
    console.log(`[leaderless] Agent ${myAgentId} listening to Swarm v1 API...`);
  });
}
