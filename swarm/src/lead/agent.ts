import { createHash } from "node:crypto";
import { createTaskExtended, getAllAgents } from "../be/db";
import { VertexClient } from "../../../bridge/vertex_client";

/**
 * DETERMINISTIC ASSIGNMENT
 * assignment = hash(task_id + agent_id + vertex_seq) % alive_agents
 */
export function deterministicAssign(
  taskId: string,
  aliveAgents: string[],
  vertexSeq: number
): string {
  if (aliveAgents.length === 0) {
    throw new Error("No alive agents available for assignment");
  }

  const sortedAgents = [...aliveAgents].sort();
  const input = `${taskId}-${vertexSeq}`;
  const hash = createHash("sha256").update(input).digest("hex");
  const hashInt = parseInt(hash.substring(0, 8), 16);
  const assignedIndex = hashInt % sortedAgents.length;

  return sortedAgents[assignedIndex];
}

/**
 * Initialize Vertex listener for leaderless consensus.
 * Every agent runs this.
 */
export function initializeVertexListener(myAgentId: string) {
  const vertex = new VertexClient();
  const bids = new Map<string, any[]>(); // taskId -> bids[]
  
  vertex.onMessage(async (data: any) => {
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

      // Check if we have enough bids to decide (e.g., wait 2s or wait for all 5)
      // For the demo, we'll wait 2 seconds after the first bid to decide
      setTimeout(() => {
        const jobBids = bids.get(jobId);
        if (!jobBids) return;

        // Sort bids by score descending, then agent_id for stability
        const sorted = [...jobBids].sort((a, b) => {
          if (b.payload.score !== a.payload.score) {
            return b.payload.score - a.payload.score;
          }
          return a.agent_id.localeCompare(b.agent_id);
        });

        const winner = sorted[0].agent_id;
        if (winner === myAgentId) {
          console.log(`[leaderless] I WON the bid for task ${jobId}! Executing...`);
          createTaskExtended(sorted[0].payload.task, {
            id: jobId,
            agentId: myAgentId,
            creatorAgentId: data.agent_id,
            status: "pending",
          });
          
          // Clear bids for this job after winning
          bids.delete(jobId);
        } else {
          console.log(`[leaderless] Agent ${winner} won task ${jobId}. I'll just watch.`);
        }
      }, 2000);
    }
  });

  vertex.connect().then(() => {
    console.log(`[leaderless] Agent ${myAgentId} listening to Swarm v1 API...`);
  });
}
