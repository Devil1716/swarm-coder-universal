// CRITICAL: This client does NOT assign tasks. It only submits to Vertex.
// Assignment happens independently on each agent via deterministic function.

export class VertexClient {
  async submitTask(task: any) {
    // Send to Vertex mesh - all agents receive in same order
    // DO NOT add any routing logic here
    console.log('Submitting task to Vertex:', task);
    // Implementation would connect to Tashi Vertex here
  }

  async getOrderedMessages() {
    // Return messages in Vertex-ordered sequence
    // All agents get same ordering
    return [];
  }
}