import type Anthropic from "@anthropic-ai/sdk";

/**
 * A client-executed tool: a JSON-schema definition the model sees, plus the
 * function the harness runs when the model calls it.
 *
 * Handlers return a string (use JSON.stringify for structured data). Throwing
 * is fine — the harness converts the error into an `is_error` tool result so
 * the model can recover.
 */
export interface AgentTool {
  definition: Anthropic.Tool;
  handler: (input: Record<string, unknown>) => Promise<string> | string;
}
