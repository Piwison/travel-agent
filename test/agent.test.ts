import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { Agent, type AgentOptions } from "../src/harness/agent.js";
import type { AgentTool } from "../src/harness/types.js";

function message(partial: {
  stop_reason: string;
  content: Array<Record<string, unknown>>;
}): Anthropic.Message {
  return partial as unknown as Anthropic.Message;
}

/** Fake Anthropic client that replays canned responses and records request params. */
function stubClient(responses: Anthropic.Message[]) {
  const calls: Array<Record<string, unknown>> = [];
  let index = 0;
  const client = {
    messages: {
      stream(params: Record<string, unknown>) {
        // Snapshot: the agent passes its live history array by reference, so
        // record what the request looked like at call time.
        calls.push(structuredClone(params));
        const msg = responses[Math.min(index++, responses.length - 1)];
        return {
          on() {
            return this;
          },
          async finalMessage() {
            return msg;
          },
        };
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

function makeAgent(
  responses: Anthropic.Message[],
  overrides: Partial<AgentOptions> = {},
): { agent: Agent; calls: Array<Record<string, unknown>> } {
  const { client, calls } = stubClient(responses);
  const agent = new Agent({
    client,
    model: "claude-opus-4-8",
    maxTokens: 1024,
    maxIterations: 5,
    systemPrompt: "test system prompt",
    ...overrides,
  });
  return { agent, calls };
}

describe("Agent harness", () => {
  it("returns assistant text on a plain end_turn", async () => {
    const { agent } = makeAgent([
      message({ stop_reason: "end_turn", content: [{ type: "text", text: "Hello, traveller!" }] }),
    ]);

    const result = await agent.send("hi");
    expect(result.text).toBe("Hello, traveller!");
    expect(result.stopReason).toBe("end_turn");
    expect(agent.history).toHaveLength(2); // user + assistant
  });

  it("executes a tool call and feeds the result back", async () => {
    const handler = vi.fn().mockResolvedValue('{"flights": []}');
    const flightTool: AgentTool = {
      definition: {
        name: "search_flights",
        description: "test",
        input_schema: { type: "object", properties: {} },
      },
      handler,
    };

    const { agent, calls } = makeAgent(
      [
        message({
          stop_reason: "tool_use",
          content: [
            { type: "text", text: "Searching... " },
            {
              type: "tool_use",
              id: "toolu_1",
              name: "search_flights",
              input: { origin: "TPE", destination: "NRT", date: "2026-08-01" },
            },
          ],
        }),
        message({
          stop_reason: "end_turn",
          content: [{ type: "text", text: "Here are your options." }],
        }),
      ],
      { tools: [flightTool] },
    );

    const result = await agent.send("flights to Tokyo");

    expect(handler).toHaveBeenCalledWith({ origin: "TPE", destination: "NRT", date: "2026-08-01" });
    expect(result.text).toBe("Searching... Here are your options.");

    // Second request must carry the tool result, matched by tool_use_id.
    const secondMessages = calls[1].messages as Array<{ role: string; content: unknown }>;
    const toolResultTurn = secondMessages.at(-1)!;
    expect(toolResultTurn.role).toBe("user");
    expect(toolResultTurn.content).toEqual([
      { type: "tool_result", tool_use_id: "toolu_1", content: '{"flights": []}' },
    ]);
  });

  it("converts a throwing handler into an is_error tool result", async () => {
    const brokenTool: AgentTool = {
      definition: {
        name: "broken",
        description: "test",
        input_schema: { type: "object", properties: {} },
      },
      handler: () => {
        throw new Error("upstream API down");
      },
    };

    const { agent, calls } = makeAgent(
      [
        message({
          stop_reason: "tool_use",
          content: [{ type: "tool_use", id: "toolu_9", name: "broken", input: {} }],
        }),
        message({ stop_reason: "end_turn", content: [{ type: "text", text: "Sorry about that." }] }),
      ],
      { tools: [brokenTool] },
    );

    await agent.send("try the tool");

    const secondMessages = calls[1].messages as Array<{ content: unknown }>;
    expect(secondMessages.at(-1)!.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_9",
        content: "Error: upstream API down",
        is_error: true,
      },
    ]);
  });

  it("flags calls to unregistered tools as errors", async () => {
    const { agent, calls } = makeAgent([
      message({
        stop_reason: "tool_use",
        content: [{ type: "tool_use", id: "toolu_2", name: "nonexistent", input: {} }],
      }),
      message({ stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] }),
    ]);

    await agent.send("hi");

    const secondMessages = calls[1].messages as Array<{ content: unknown }>;
    expect(secondMessages.at(-1)!.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_2",
        content: "Unknown tool: nonexistent",
        is_error: true,
      },
    ]);
  });

  it("throws when a turn exceeds maxIterations", async () => {
    const loopingTool: AgentTool = {
      definition: {
        name: "loop",
        description: "test",
        input_schema: { type: "object", properties: {} },
      },
      handler: () => "again!",
    };

    // The stub replays its last response forever -> the model "never finishes".
    const { agent } = makeAgent(
      [
        message({
          stop_reason: "tool_use",
          content: [{ type: "tool_use", id: "toolu_3", name: "loop", input: {} }],
        }),
      ],
      { tools: [loopingTool], maxIterations: 3 },
    );

    await expect(agent.send("go")).rejects.toThrow(/exceeded 3 tool iterations/);
  });
});
