import Anthropic from "@anthropic-ai/sdk";
import type { Effort } from "../config.js";
import type { AgentTool } from "./types.js";

export interface AgentOptions {
  /** Inject a client for testing; defaults to a real one reading env credentials. */
  client?: Anthropic;
  model: string;
  maxTokens: number;
  maxIterations: number;
  effort?: Effort;
  systemPrompt: string;
  /** Client-executed tools (the harness runs their handlers). */
  tools?: AgentTool[];
  /** Server-executed tools (e.g. web search) — run on Anthropic's side. */
  serverTools?: Anthropic.Messages.ToolUnion[];
}

export interface TurnResult {
  /** Assistant text produced across the whole turn, including between tool calls. */
  text: string;
  stopReason: Anthropic.Message["stop_reason"];
}

/**
 * The agent harness: owns the conversation history and drives the
 * model -> tool -> model loop until the model finishes its turn.
 *
 * Loop per user turn:
 *   1. Stream a model response (adaptive thinking, cached system prompt).
 *   2. `tool_use`   -> run the requested handlers (in parallel), send all
 *                      results back in one user message, go to 1.
 *      `pause_turn` -> a server-side tool paused mid-turn; re-send to resume.
 *      anything else -> the turn is over.
 */
export class Agent {
  private readonly client: Anthropic;
  private readonly toolsByName: Map<string, AgentTool>;
  private readonly toolDefs: Anthropic.Messages.ToolUnion[];
  private messages: Anthropic.MessageParam[] = [];

  constructor(private readonly options: AgentOptions) {
    this.client = options.client ?? new Anthropic();
    const tools = options.tools ?? [];
    this.toolsByName = new Map(tools.map((t) => [t.definition.name, t]));
    this.toolDefs = [...(options.serverTools ?? []), ...tools.map((t) => t.definition)];
  }

  get history(): readonly Anthropic.MessageParam[] {
    return this.messages;
  }

  reset(): void {
    this.messages = [];
  }

  /**
   * Send one user message and run the loop to completion.
   * @param onText streaming callback for assistant text deltas
   */
  async send(userInput: string, onText?: (delta: string) => void): Promise<TurnResult> {
    this.messages.push({ role: "user", content: userInput });
    const parts: string[] = [];

    for (let iteration = 0; iteration < this.options.maxIterations; iteration++) {
      const message = await this.requestAssistantTurn(onText);
      this.messages.push({ role: "assistant", content: message.content });
      parts.push(extractText(message));

      switch (message.stop_reason) {
        case "pause_turn":
          continue;
        case "tool_use": {
          const results = await this.executeTools(message.content);
          if (results.length === 0) {
            return { text: parts.join(""), stopReason: message.stop_reason };
          }
          this.messages.push({ role: "user", content: results });
          continue;
        }
        case "refusal":
          return {
            text: parts.join("") || "I can't help with that request.",
            stopReason: message.stop_reason,
          };
        default:
          // end_turn, max_tokens, stop_sequence
          return { text: parts.join(""), stopReason: message.stop_reason };
      }
    }

    throw new Error(
      `Agent exceeded ${this.options.maxIterations} tool iterations in a single turn`,
    );
  }

  private async requestAssistantTurn(onText?: (delta: string) => void): Promise<Anthropic.Message> {
    const stream = this.client.messages.stream({
      model: this.options.model,
      max_tokens: this.options.maxTokens,
      system: [
        {
          type: "text",
          text: this.options.systemPrompt,
          // Prefix caching: the system prompt is frozen, so every turn after
          // the first reads it from cache. Keep dynamic context in messages.
          cache_control: { type: "ephemeral" },
        },
      ],
      thinking: { type: "adaptive" },
      output_config: { effort: this.options.effort ?? "high" },
      ...(this.toolDefs.length > 0 ? { tools: this.toolDefs } : {}),
      messages: this.messages,
    });
    if (onText) stream.on("text", onText);
    return stream.finalMessage();
  }

  private async executeTools(
    content: Anthropic.ContentBlock[],
  ): Promise<Anthropic.ToolResultBlockParam[]> {
    const toolUses = content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );

    return Promise.all(
      toolUses.map(async (block): Promise<Anthropic.ToolResultBlockParam> => {
        const tool = this.toolsByName.get(block.name);
        if (!tool) {
          return {
            type: "tool_result",
            tool_use_id: block.id,
            content: `Unknown tool: ${block.name}`,
            is_error: true,
          };
        }
        try {
          const result = await tool.handler(block.input as Record<string, unknown>);
          return { type: "tool_result", tool_use_id: block.id, content: result };
        } catch (error) {
          return {
            type: "tool_result",
            tool_use_id: block.id,
            content: `Error: ${error instanceof Error ? error.message : String(error)}`,
            is_error: true,
          };
        }
      }),
    );
  }
}

function extractText(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
}
