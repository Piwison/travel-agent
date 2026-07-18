# travel-agent

A personal travel agent powered by Claude. This repo contains the **agent harness** (the model ↔ tool loop), a set of travel tools, and a terminal chat interface — the starting structure for the project.

## Quick start

```bash
npm install
cp .env.example .env   # add your ANTHROPIC_API_KEY
npm run dev
```

```
You: I want a 5-day trip to Tokyo in November, flying from Taipei, mid-range budget
Agent: ...streams a plan, searching flights/hotels via tools...
```

Confirmed plans are saved to `itineraries/*.md` by the `save_itinerary` tool.

## Your trip: `trip.json`

`trip.json` holds facts about the current trip. It's loaded at startup and handed to the agent with your first message (as a `<trip-context>` block), so the agent never re-asks about — or re-searches — things that are already settled. It's currently set to a Japan trip with the flight and hotel already booked; fill in dates, cities, and booking details as you have them:

```json
{
  "destination": "Japan",
  "cities": ["Tokyo", "Kyoto"],
  "dates": { "start": "2026-11-02", "end": "2026-11-09" },
  "bookings": {
    "flight": { "booked": true, "details": "TPE -> NRT, arrives 13:40" },
    "hotel": { "booked": true, "details": "Shinjuku, 5 nights" }
  },
  "interests": ["food", "temples"]
}
```

Empty fields are omitted from the context, so a sparse file is fine. Delete the file to go back to fully open-ended planning.

## How the harness works

`src/harness/agent.ts` owns the conversation history and drives one loop per user turn:

```
user message
     │
     ▼
┌─ model request (streaming, adaptive thinking, cached system prompt) ─┐
│                                                                      │
│  stop_reason = tool_use   → run handlers in parallel,                │
│                             return all tool_results, loop            │
│  stop_reason = pause_turn → server tool (web search) paused,         │
│                             re-send to resume, loop                  │
│  stop_reason = end_turn / max_tokens / refusal → turn complete       │
└──────────────────────────────────────────────────────────────────────┘
```

Design choices:

- **Model:** `claude-opus-4-8` with adaptive thinking and `effort: high` (all overridable via env, see `.env.example`).
- **Streaming always** — large `max_tokens` without HTTP timeouts; the CLI prints deltas live.
- **Prompt caching** — the system prompt is frozen and marked `cache_control: ephemeral`, so multi-turn conversations reuse the cached prefix.
- **Tool errors don't crash the loop** — a throwing handler becomes an `is_error` tool result the model can recover from.
- **`maxIterations` guard** — a hard cap on tool round-trips per turn prevents runaway loops.

## Project structure

```
src/
├── index.ts            # CLI chat entry point (readline REPL)
├── config.ts           # model / token / effort configuration (env-overridable)
├── trip.ts             # trip.json loader + <trip-context> formatter
├── harness/
│   ├── agent.ts        # the agentic loop — conversation state, tool dispatch
│   └── types.ts        # AgentTool interface (definition + handler)
├── prompts/
│   └── system.ts       # travel-agent persona (frozen for prompt caching)
└── tools/
    ├── index.ts        # tool registry (client tools + server tools)
    ├── flights.ts      # search_flights — stub data, swap in a real API
    ├── hotels.ts       # search_hotels  — stub data, swap in a real API
    └── itinerary.ts    # save_itinerary — writes markdown to itineraries/
test/
└── agent.test.ts       # harness tests against a stubbed Anthropic client
```

## Adding a tool

1. Create `src/tools/my-tool.ts`:

```ts
import type { AgentTool } from "../harness/types.js";

export const myTool: AgentTool = {
  definition: {
    name: "my_tool",
    description: "What it does and when the model should call it.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "..." } },
      required: ["query"],
    },
  },
  handler: async (input) => {
    // Return a string; JSON.stringify structured data. Throwing is safe —
    // the harness converts it into an is_error tool result.
    return JSON.stringify({ answer: 42 });
  },
};
```

2. Register it in `src/tools/index.ts` (`travelTools` array).
3. Mention when to use it in `src/prompts/system.ts` if it needs steering.

## Scripts

| Script              | What it does                          |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Start the CLI chat (loads `.env`)     |
| `npm test`          | Run harness tests (no API key needed) |
| `npm run typecheck` | `tsc --noEmit`                        |
| `npm run build`     | Compile to `dist/`                    |

## Roadmap ideas

- Replace flight/hotel stubs with real APIs (Duffel, Amadeus, Booking.com)
- Persist conversation history across sessions (memory file or database)
- Traveller preference profile (home airport, seat/hotel preferences, budget defaults)
- Web UI on top of the same harness
- Multi-city routing and budget tracking tools
