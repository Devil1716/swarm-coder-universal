// CRITICAL: This client does NOT assign tasks. It only submits to the shared API.
// Assignment happens independently on each agent via deterministic function on the ordered stream.
export class VertexClient {
  private url: string;
  private eventSource: any | undefined;
  private onMessageCallback: ((data: any) => void) | undefined;

  constructor(url?: string) {
    this.url = url || process.env.SWARM_API_URL || "http://localhost:3013/v1/swarm";
  }

  /**
   * Connect to the SSE stream for identical message ordering.
   */
  public async connect(): Promise<void> {
    const apiKey = process.env.API_KEY;
    const streamUrl = `${this.url}/stream${apiKey ? `?api_key=${apiKey}` : ""}`;
    console.log(`Connecting to Swarm SSE stream: ${streamUrl}`);
    
    // In Bun/Node environment, we use fetch with streaming for SSE
    const response = await fetch(streamUrl);
    if (!response.body) {
      throw new Error("Failed to connect to SSE stream: No response body");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    (async () => {
      let buffer = "";
      console.log(`[sse] Stream reader started for ${streamUrl}`);
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          console.log("[sse] Stream reader done");
          break;
        }

        const chunk = decoder.decode(value, { stream: true });
        console.log(`[sse] Received chunk (${chunk.length} bytes)`);
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const jsonStr = line.substring(6);
            try {
              const data = JSON.parse(jsonStr);
              if (this.onMessageCallback) {
                this.onMessageCallback(data);
              }
            } catch (e) {
              console.error("Error parsing SSE data:", e);
            }
          }
        }
      }
    })().catch(err => console.error("SSE Stream error:", err));
  }

  public onMessage(callback: (data: any) => void): void {
    this.onMessageCallback = callback;
  }

  /**
   * Submit a task, bid, result, or heartbeat to the shared API.
   * Broadcasts to all peers for redundancy in a mesh-like fashion.
   */
  public async submitTask(message: any): Promise<void> {
    const peers = [
      "http://api:3013/v1/swarm", // Primary via Docker network
      "http://localhost:3013/v1/swarm" // Local fallback
    ];

    const apiKey = process.env.API_KEY;

    await Promise.all(peers.map(async (url) => {
      try {
        const response = await fetch(`${url}/task`, {
          method: "POST",
          headers: { 
            "Content-Type": "application/json",
            ...(apiKey ? { "Authorization": `Bearer ${apiKey}` } : {})
          },
          body: JSON.stringify(message),
          // Set a short timeout for mesh-like broadcast redundancy
          signal: AbortSignal.timeout(2000)
        });

        if (!response.ok) {
          const errText = await response.text();
          // Log only if it's not a common failure (like local fallback failing in docker)
          if (url.includes('api:3013')) {
            console.error(`Failed to submit to Swarm API (${url}): ${response.status} ${errText}`);
          }
        }
      } catch (err) {
        // Ignore failures of redundant peers
      }
    }));
  }

  public disconnect(): void {
    // Stream cleanup if needed
  }

  /**
   * MOCK: Returns ordered messages from the API log.
   * In the new architecture, agents listen to the stream real-time.
   */
  public async getOrderedMessages(): Promise<any[]> {
    return []; // Handled via onMessage callback now
  }
}
