# travel-agent

A **personal travel web app** to manage your trip, powered by Claude. The backend is an agent harness (the model ↔ tool loop) exposed through a small Express API; the frontend is a single-page app with three panels:

- **Trip** — your trip profile (destination, dates, what's booked), editable in the UI *and* kept current by the agent via its `update_trip` tool
- **Itineraries** — plans the agent has saved as markdown
- **Travel agent** — streaming chat with the agent (flights/hotels/web search tools)

## Quick start

```bash
npm install
cp .env.example .env   # add your ANTHROPIC_API_KEY
npm run dev            # → http://localhost:3000
```

Tell the agent things like *"we land in Narita on Nov 2nd"* — it records facts with `update_trip` (the Trip panel refreshes), and saves confirmed plans with `save_itinerary` (they appear under Itineraries). A terminal version of the same agent is available via `npm run dev:cli`.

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
├── server.ts           # Express app: static frontend + REST API + SSE chat
├── index.ts            # CLI chat (same agent, terminal UI)
├── config.ts           # model / token / effort configuration (env-overridable)
├── trip.ts             # trip.json load/save, patch merge, <trip-context> formatter
├── harness/
│   ├── agent.ts        # the agentic loop — conversation state, tool dispatch
│   └── types.ts        # AgentTool interface (definition + handler)
├── prompts/
│   └── system.ts       # travel-agent persona (frozen for prompt caching)
└── tools/
    ├── index.ts        # tool registry (client tools + server tools)
    ├── flights.ts      # search_flights — stub data, swap in a real API
    ├── hotels.ts       # search_hotels  — stub data, swap in a real API
    ├── itinerary.ts    # save_itinerary — writes markdown to itineraries/
    └── update-trip.ts  # update_trip — agent keeps trip.json current
public/
├── index.html          # single-page UI: trip panel, itineraries, chat
├── app.js              # fetch/SSE client logic (no build step)
└── style.css
test/
├── agent.test.ts       # harness tests against a stubbed Anthropic client
├── trip.test.ts        # trip patch/format tests
└── server.test.ts      # API tests against a live in-process server
```

## API

| Endpoint                     | Description                                          |
| ---------------------------- | ---------------------------------------------------- |
| `GET /api/trip`              | Trip profile (trip.json)                             |
| `PUT /api/trip`              | Replace the trip profile                             |
| `GET /api/itineraries`       | List saved itineraries                               |
| `GET /api/itineraries/:slug` | Fetch one itinerary (markdown)                       |
| `POST /api/chat`             | `{message}` → SSE stream of `{type:"text", delta}` events, then `{type:"done"}` |
| `POST /api/chat/reset`       | Start a fresh conversation                           |

The server keeps one in-memory conversation (it's a personal app) and injects the trip context into the first message of each conversation — never into the system prompt, so the prompt-cache prefix stays intact.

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

| Script              | What it does                             |
| ------------------- | ---------------------------------------- |
| `npm run dev`       | Start the web app at `localhost:3000`    |
| `npm run dev:cli`   | Terminal chat with the same agent        |
| `npm test`          | Run all tests (no API key needed)        |
| `npm run typecheck` | `tsc --noEmit`                           |
| `npm run build`     | Compile to `dist/` (`npm start` to run)  |

## Roadmap ideas

- Day-by-day itinerary editor in the UI (structured data instead of markdown)
- Persist conversation history across server restarts
- Packing checklist and budget tracking panels (each is just a tool + an endpoint + a card)
- Replace flight/hotel stubs with real APIs (Duffel, Amadeus, Booking.com)
- Markdown rendering in the chat and itinerary views
- Auth + hosting if the app ever leaves localhost (it currently has none — keep it local)
