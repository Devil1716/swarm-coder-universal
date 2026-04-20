import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import {
  createTaskExtended,
  getActiveTaskCount,
  getAgentById,
  getDb,
  getTaskById,
  hasCapacity,
  getAllAgents,
} from "@/be/db";
import { findDuplicateTask } from "@/tools/task-dedup";
import { createToolRegistrar } from "@/tools/utils";
import { AgentTaskSchema } from "@/types";
import { deterministicAssign } from "../lead/agent";
import { VertexClient } from "../../../bridge/vertex_client";

const vertex = new VertexClient();
// We don't await connect() at top level to avoid blocking the whole tool registration
vertex.connect().catch(console.error);

export const registerSendTaskTool = (server: McpServer) => {
  createToolRegistrar(server)(
    "send-task",
    {
      title: "Send a task",
      annotations: { destructiveHint: false },
      description:
        "Sends a task to a specific agent, creates an unassigned task for the pool, or offers a task for acceptance.",
      inputSchema: z.object({
        agentId: z
          .uuid()
          .optional()
          .describe("The agent to assign/offer task to. Omit to create unassigned task for pool."),
        task: z.string().min(1).describe("The task description to send."),
        offerMode: z
          .boolean()
          .default(false)
          .describe("If true, offer the task instead of direct assign (agent must accept/reject)."),
        taskType: z
          .string()
          .max(50)
          .optional()
          .describe("Task type (e.g., 'bug', 'feature', 'review')."),
        tags: z
          .array(z.string())
          .optional()
          .describe("Tags for filtering (e.g., ['urgent', 'frontend'])."),
        priority: z
          .number()
          .int()
          .min(0)
          .max(100)
          .optional()
          .describe("Priority 0-100 (default: 50)."),
        dependsOn: z.array(z.uuid()).optional().describe("Task IDs this task depends on."),
        parentTaskId: z
          .uuid()
          .optional()
          .describe(
            "Parent task ID for session continuity. Child task will resume the parent's Claude session. Auto-routes to the same worker unless agentId is explicitly provided.",
          ),
        dir: z
          .string()
          .min(1)
          .startsWith("/")
          .optional()
          .describe(
            "Working directory (absolute path) for the agent to start in. If the directory doesn't exist, falls back to the default working directory.",
          ),
        vcsRepo: z
          .string()
          .optional()
          .describe(
            "VCS repo identifier (e.g., 'desplega-ai/agent-swarm' for GitHub or 'group/project' for GitLab). Links the task to a registered repo for workspace context.",
          ),
        model: z
          .enum(["haiku", "sonnet", "opus"])
          .optional()
          .describe(
            "Model to use for this task ('haiku', 'sonnet', or 'opus'). If not set, uses agent/global config MODEL_OVERRIDE or defaults to 'opus'.",
          ),
        allowDuplicate: z
          .boolean()
          .default(false)
          .describe(
            "If true, skip duplicate detection and create the task even if a similar one exists.",
          ),
        slackChannelId: z
          .string()
          .optional()
          .describe(
            "Slack channel ID to post progress updates to. Use this to propagate Slack context when delegating from a Slack thread.",
          ),
        slackThreadTs: z
          .string()
          .optional()
          .describe(
            "Slack thread timestamp. Required with slackChannelId for thread-level updates.",
          ),
        slackUserId: z.string().optional().describe("Slack user ID of the original requester."),
      }),
      outputSchema: z.object({
        yourAgentId: z.string().uuid().optional(),
        success: z.boolean(),
        message: z.string(),
        task: AgentTaskSchema.optional(),
      }),
    },
    async (
      {
        agentId,
        task,
        offerMode,
        taskType,
        tags,
        priority,
        dependsOn,
        dir,
        parentTaskId,
        vcsRepo,
        model,
        allowDuplicate,
        slackChannelId,
        slackThreadTs,
        slackUserId,
      },
      requestInfo,
      _meta,
    ) => {
      if (!requestInfo.agentId) {
        return {
          content: [
            {
              type: "text",
              text: 'Agent ID not found. The MCP client should define the "X-Agent-ID" header.',
            },
          ],
          structuredContent: {
            yourAgentId: requestInfo.agentId,
            success: false,
            message: 'Agent ID not found. The MCP client should define the "X-Agent-ID" header.',
          },
        };
      }

      if (agentId === requestInfo.agentId) {
        return {
          content: [
            {
              type: "text",
              text: "Cannot send a task to yourself, are you drunk?",
            },
          ],
          structuredContent: {
            yourAgentId: requestInfo.agentId,
            success: false,
            message: "Cannot send a task to yourself, are you drunk?",
          },
        };
      }

      const effectiveVcsRepo = vcsRepo;

      // Auto-default parentTaskId to caller's current task for tree tracking
      const effectiveParentTaskId = parentTaskId ?? requestInfo.sourceTaskId;

      // CRITICAL: Leaderless submission. We don't assign here.
      // We submit to Vertex, and every agent (including us) will receive it
      // in the same order and deterministically decide who runs it.
      vertex.submitTask({
        task,
        creatorAgentId: requestInfo.agentId,
        parentTaskId: effectiveParentTaskId,
        taskType,
        tags,
        priority,
        dir,
        vcsRepo,
        model,
        slackChannelId,
        slackThreadTs,
        slackUserId,
        timestamp: Date.now(),
      });

      return {
        content: [{ type: "text", text: `Task submitted to Vertex mesh for leaderless assignment.` }],
        structuredContent: {
          yourAgentId: requestInfo.agentId,
          success: true,
          message: "Submitted to Vertex",
        },
      };
    },
  );
};
