import type { IncomingMessage, ServerResponse } from "node:http";
import { getPathSegments, parseBody, json, jsonError } from "./utils";

// In-memory store for identical message ordering (would be Firestore in production)
const messageLog: any[] = [];
const clients: Set<ServerResponse> = new Set();

/**
 * Handle /v1/swarm endpoints
 * POST /v1/swarm/task - Submit a message (bid, result, heartbeat, etc.)
 * GET /v1/swarm/stream - SSE stream for ordered message broadcast
 */
export async function handleSwarmV1(req: IncomingMessage, res: ServerResponse, segments: string[]): Promise<boolean> {
  if (segments[0] !== "v1" || segments[1] !== "swarm") {
    return false;
  }

  console.log(`[swarm-v1] Handling ${req.method} ${req.url}`);
  const action = segments[2];

  // GET /v1/swarm/stream - SSE Stream
  if (req.method === "GET" && action === "stream") {
    // Check auth for SSE (can be query param or header)
    const apiKey = process.env.API_KEY;
    const url = new URL(req.url || "", `http://${req.headers.host || 'localhost'}`);
    const queryKey = url.searchParams.get("api_key");
    const authHeader = req.headers.authorization;
    const providedKey = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : queryKey;

    if (apiKey && providedKey !== apiKey) {
      console.log(`[auth] Unauthorized SSE connection attempt. Provided: ${providedKey}, Expected: ${apiKey}`);
      jsonError(res, "Unauthorized", 401);
      return true;
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    });

    // Send existing log to the new client
    for (const msg of messageLog) {
      res.write(`data: ${JSON.stringify(msg)}\n\n`);
    }

    clients.add(res);

    req.on("close", () => {
      clients.delete(res);
    });

    return true;
  }

  // POST /v1/swarm/task - Submit message
  if (req.method === "POST" && action === "task") {
    try {
      const body = await parseBody(req);
      const message = {
        ...body,
        id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        server_timestamp: Date.now(),
        sequence: messageLog.length,
      };

      messageLog.push(message);

      // Broadcast to all connected SSE clients
      const data = `data: ${JSON.stringify(message)}\n\n`;
      for (const client of clients) {
        client.write(data);
      }

      json(res, { success: true, message: "Broadcasted", sequence: message.sequence });
    } catch (err) {
      jsonError(res, "Invalid request body");
    }
    return true;
  }

  return false;
}
