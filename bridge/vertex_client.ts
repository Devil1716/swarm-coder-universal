import WebSocket from "ws";

export interface VertexMessage {
  type: "submit" | "assignment" | "result" | "heartbeat" | "sync";
  payload: unknown;
  agent_id?: string;
  timestamp_ms?: number;
}

export interface TaskSubmission {
  task_id: string;
  task: string;
  domain?: string;
  priority?: number;
}

export interface TaskAssignment {
  task_id: string;
  chunk_index: number;
  chunk: string;
  assigned_agent: string;
  assigned_at_ms: number;
}

export interface ChunkResult {
  task_id: string;
  chunk_index: number;
  result: string;
  result_hash: string;
  agent_id: string;
  processed_at_ms: number;
}

export interface VertexClientConfig {
  vertex_url: string;
  agent_id: string;
  signing_key?: Uint8Array;
  on_assignment?: (assignment: TaskAssignment) => Promise<void>;
  on_heartbeat?: () => void;
  reconnect_interval_ms?: number;
}

export class VertexClient {
  private ws: WebSocket | null = null;
  private config: VertexClientConfig;
  private reconnect_interval_ms: number;
  private heartbeat_interval: NodeJS.Timeout | null = null;
  private reconnect_timeout: NodeJS.Timeout | null = null;
  private pending_submissions: Map<string, TaskSubmission> = new Map();
  private last_sequence: number = 0;

  constructor(config: VertexClientConfig) {
    this.config = config;
    this.reconnect_interval_ms = config.reconnect_interval_ms ?? 5000;
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.config.vertex_url);

      this.ws.on("open", () => {
        console.log(`[VertexClient] Connected to ${this.config.vertex_url}`);
        this.start_heartbeat();
        this.request_sync();
        resolve();
      });

      this.ws.on("message", (data) => {
        try {
          const msg = JSON.parse(data.toString()) as VertexMessage;
          this.handle_message(msg);
        } catch (err) {
          console.error("[VertexClient] Failed to parse message:", err);
        }
      });

      this.ws.on("close", () => {
        console.log("[VertexClient] Connection closed");
        this.stop_heartbeat();
        this.schedule_reconnect();
      });

      this.ws.on("error", (err) => {
        console.error("[VertexClient] WebSocket error:", err);
        reject(err);
      });
    });
  }

  disconnect(): void {
    this.stop_heartbeat();
    if (this.reconnect_timeout) {
      clearTimeout(this.reconnect_timeout);
      this.reconnect_timeout = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  async submit_task(task_id: string, task: string, domain = "coding", priority = 50): Promise<void> {
    const submission: TaskSubmission = { task_id, task, domain, priority };
    this.pending_submissions.set(task_id, submission);

    this.send({
      type: "submit",
      payload: submission,
      agent_id: this.config.agent_id,
      timestamp_ms: Date.now(),
    });
  }

  async submit_result(result: ChunkResult): Promise<void> {
    this.send({
      type: "result",
      payload: result,
      agent_id: this.config.agent_id,
      timestamp_ms: Date.now(),
    });
  }

  private send(msg: VertexMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      console.warn("[VertexClient] Not connected, cannot send message");
    }
  }

  private handle_message(msg: VertexMessage): void {
    switch (msg.type) {
      case "assignment":
        this.last_sequence++;
        this.config.on_assignment?.(msg.payload as TaskAssignment);
        break;
      case "heartbeat":
        this.config.on_heartbeat?.();
        break;
      case "sync":
        console.log("[VertexClient] Received sync");
        break;
      default:
        console.log("[VertexClient] Unknown message type:", msg.type);
    }
  }

  private request_sync(): void {
    this.send({
      type: "sync",
      payload: { agent_id: this.config.agent_id },
      agent_id: this.config.agent_id,
      timestamp_ms: Date.now(),
    });
  }

  private start_heartbeat(): void {
    this.heartbeat_interval = setInterval(() => {
      this.send({
        type: "heartbeat",
        payload: { agent_id: this.config.agent_id },
        agent_id: this.config.agent_id,
        timestamp_ms: Date.now(),
      });
    }, 5000);
  }

  private stop_heartbeat(): void {
    if (this.heartbeat_interval) {
      clearInterval(this.heartbeat_interval);
      this.heartbeat_interval = null;
    }
  }

  private schedule_reconnect(): void {
    if (this.reconnect_timeout) return;

    this.reconnect_timeout = setTimeout(async () => {
      this.reconnect_timeout = null;
      try {
        await this.connect();
      } catch {
        this.schedule_reconnect();
      }
    }, this.reconnect_interval_ms);
  }

  get_last_sequence(): number {
    return this.last_sequence;
  }

  is_connected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }
}

export function create_vertex_client(config: VertexClientConfig): VertexClient {
  return new VertexClient(config);
}