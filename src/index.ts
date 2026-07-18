import * as readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";
import { Agent } from "./harness/agent.js";
import { SYSTEM_PROMPT } from "./prompts/system.js";
import { travelServerTools, travelTools } from "./tools/index.js";
import { formatTripContext, loadTrip } from "./trip.js";

async function main(): Promise<void> {
  const agent = new Agent({
    model: config.model,
    maxTokens: config.maxTokens,
    maxIterations: config.maxIterations,
    effort: config.effort,
    systemPrompt: SYSTEM_PROMPT,
    tools: travelTools,
    serverTools: travelServerTools,
  });

  console.log(`Personal Travel Agent  (model: ${config.model})`);

  // Trip context goes into the first *message*, not the system prompt, so the
  // cached system-prompt prefix stays byte-identical across sessions.
  let tripContext: string | null = null;
  try {
    const trip = loadTrip();
    if (trip) {
      tripContext = formatTripContext(trip);
      if (tripContext) {
        console.log("Loaded trip.json:");
        console.log(tripContext.replace(/^/gm, "  "));
      }
    }
  } catch (error) {
    console.warn(
      `Could not read trip.json: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  console.log("Tell me about the trip you have in mind. Type 'exit' to quit.\n");

  const rl = readline.createInterface({ input: stdin, output: stdout });
  let firstMessage = true;

  for (;;) {
    const line = (await rl.question("You: ")).trim();
    if (!line) continue;
    if (["exit", "quit"].includes(line.toLowerCase())) break;

    const text =
      firstMessage && tripContext
        ? `<trip-context>\n${tripContext}\n</trip-context>\n\n${line}`
        : line;
    firstMessage = false;

    stdout.write("\nAgent: ");
    try {
      const result = await agent.send(text, (delta) => stdout.write(delta));
      stdout.write("\n\n");
      if (result.stopReason === "max_tokens") {
        console.log("[response truncated: hit max_tokens — raise AGENT_MAX_TOKENS]\n");
      }
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) {
        console.error(
          "\nAuthentication failed. Set ANTHROPIC_API_KEY in .env (see .env.example) or run `ant auth login`.\n",
        );
      } else if (error instanceof Anthropic.APIError) {
        console.error(`\nAPI error ${error.status}: ${error.message}\n`);
      } else {
        console.error("\nError:", error, "\n");
      }
    }
  }

  rl.close();
}

main();
