import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import express, { type Express } from "express";
import { config } from "./config.js";
import { Agent } from "./harness/agent.js";
import { SYSTEM_PROMPT } from "./prompts/system.js";
import { ITINERARY_DIR } from "./tools/itinerary.js";
import { travelServerTools, travelTools } from "./tools/index.js";
import { formatTripContext, loadTrip, saveTrip, type Trip } from "./trip.js";

export function createApp(): Express {
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use(express.static(path.join(process.cwd(), "public")));

  // One conversation for this personal app. Created lazily so trip/itinerary
  // endpoints (and tests) work without API credentials.
  let agent: Agent | null = null;
  let firstMessage = true;
  let chatBusy = false;

  function getAgent(): Agent {
    agent ??= new Agent({
      model: config.model,
      maxTokens: config.maxTokens,
      maxIterations: config.maxIterations,
      effort: config.effort,
      systemPrompt: SYSTEM_PROMPT,
      tools: travelTools,
      serverTools: travelServerTools,
    });
    return agent;
  }

  // ---- Trip profile ----------------------------------------------------

  app.get("/api/trip", (_req, res) => {
    res.json(loadTrip() ?? {});
  });

  app.put("/api/trip", (req, res) => {
    saveTrip(req.body as Trip);
    res.json(loadTrip() ?? {});
  });

  // ---- Itineraries -----------------------------------------------------

  app.get("/api/itineraries", async (_req, res) => {
    try {
      const files = await readdir(ITINERARY_DIR);
      res.json(
        files
          .filter((file) => file.endsWith(".md"))
          .map((file) => ({ slug: file.replace(/\.md$/, "") })),
      );
    } catch {
      res.json([]); // directory doesn't exist yet
    }
  });

  app.get("/api/itineraries/:slug", async (req, res) => {
    const { slug } = req.params;
    if (!/^[a-z0-9-]+$/.test(slug)) {
      res.status(400).json({ error: "invalid slug" });
      return;
    }
    try {
      const markdown = await readFile(path.join(ITINERARY_DIR, `${slug}.md`), "utf8");
      res.type("text/markdown").send(markdown);
    } catch {
      res.status(404).json({ error: "not found" });
    }
  });

  // ---- Chat (SSE streaming) --------------------------------------------

  app.post("/api/chat/reset", (_req, res) => {
    agent?.reset();
    firstMessage = true;
    res.json({ ok: true });
  });

  app.post("/api/chat", async (req, res) => {
    const message =
      typeof (req.body as { message?: unknown })?.message === "string"
        ? (req.body as { message: string }).message.trim()
        : "";
    if (!message) {
      res.status(400).json({ error: "message required" });
      return;
    }
    if (chatBusy) {
      res.status(409).json({ error: "a chat turn is already running" });
      return;
    }
    chatBusy = true;

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.flushHeaders();

    const send = (event: Record<string, unknown>) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    // Trip context rides on the first message of a conversation, keeping the
    // cached system prompt byte-identical across sessions.
    let text = message;
    if (firstMessage) {
      try {
        const trip = loadTrip();
        const context = trip ? formatTripContext(trip) : "";
        if (context) text = `<trip-context>\n${context}\n</trip-context>\n\n${message}`;
      } catch {
        // unreadable trip.json — proceed without context
      }
      firstMessage = false;
    }

    try {
      const result = await getAgent().send(text, (delta) => send({ type: "text", delta }));
      send({ type: "done", stopReason: result.stopReason });
    } catch (error) {
      const detail =
        error instanceof Anthropic.AuthenticationError
          ? "Authentication failed — set ANTHROPIC_API_KEY in .env (see .env.example)."
          : error instanceof Anthropic.APIError
            ? `API error ${error.status}: ${error.message}`
            : error instanceof Error
              ? error.message
              : String(error);
      send({ type: "error", message: detail });
    } finally {
      chatBusy = false;
      res.end();
    }
  });

  return app;
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => {
    console.log(`Personal travel app running at http://localhost:${port}  (model: ${config.model})`);
  });
}
