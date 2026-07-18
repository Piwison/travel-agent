export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export const config = {
  /** Model driving the agent loop. */
  model: process.env.ANTHROPIC_MODEL ?? "claude-opus-4-8",
  /** Output token ceiling per request. The harness always streams, so large values are safe. */
  maxTokens: Number(process.env.AGENT_MAX_TOKENS ?? 64_000),
  /** Hard cap on model<->tool round-trips within a single user turn. */
  maxIterations: Number(process.env.AGENT_MAX_ITERATIONS ?? 20),
  /** Reasoning depth vs. cost/latency tradeoff. */
  effort: (process.env.AGENT_EFFORT ?? "high") as Effort,
};
