# travel-agent

Personal travel **web app** to manage a trip, powered by Claude: a custom agent harness (model ↔ tool loop) + travel tools, exposed via an Express API with a no-build static frontend. TypeScript, ESM, Node 22+. Current trip: Japan, flight + hotel already booked (see `trip.json`).

## Commands

- `npm run dev` — start the web app at `localhost:3000` (loads `.env` via `--env-file-if-exists`)
- `npm run dev:cli` — terminal chat with the same agent
- `npm test` — vitest; Anthropic client is stubbed / never constructed, no API key needed
- `npm run typecheck` — `tsc --noEmit`
- `npm run build` — compile `src/` to `dist/` (`npm start` runs it)

## Architecture

- `src/server.ts` — Express app (`createApp()` exported for tests; listens only when run directly). Serves `public/`, REST endpoints for trip + itineraries, and `POST /api/chat` which streams agent output as SSE (`{type:"text"|"done"|"error"}` events). One in-memory conversation; the `Agent` is created lazily so non-chat endpoints work without credentials.
- `public/` — single-page frontend, no build step: trip panel (view/edit), itinerary list/viewer, streaming chat. After each chat turn it re-fetches trip + itineraries because the agent may have changed them via tools.
- `src/harness/agent.ts` — the core loop. Owns conversation history; per user turn it streams a model response, dispatches `tool_use` blocks to registered handlers (parallel, all results in one user message), resumes on `pause_turn`, and stops on `end_turn`/`max_tokens`/`refusal`. Guarded by `maxIterations`.
- `src/harness/types.ts` — `AgentTool` = `{ definition: Anthropic.Tool, handler }`. Handlers return strings; throwing becomes an `is_error` tool result.
- `src/tools/` — one file per tool, registered in `src/tools/index.ts`. `travelTools` are client-executed; `travelServerTools` (web search) run on Anthropic's side.
- `src/prompts/system.ts` — the persona. **Keep it frozen** (no timestamps/interpolation) — it carries a `cache_control` breakpoint for prompt caching.
- `src/config.ts` — model (`claude-opus-4-8` default), max tokens, effort, iteration cap; all env-overridable.
- `src/trip.ts` + `trip.json` — trip profile (destination, dates, what's already booked). Load/save plus `applyTripPatch` (deep merge; arrays replaced). Both server and CLI inject it into the **first user message** as a `<trip-context>` block — never into the system prompt, which must stay frozen for caching. The prompt tells the model to treat it as ground truth and skip searches for already-booked items. The agent's `update_trip` tool patches this file mid-conversation.

## Conventions

- Strict TypeScript, ESM with NodeNext — relative imports need the `.js` suffix.
- Use SDK types (`Anthropic.MessageParam`, `Anthropic.Tool`, `Anthropic.ToolUseBlock`, ...) — don't define parallel interfaces.
- Always stream (`client.messages.stream` + `finalMessage()`); adaptive thinking; no sampling params (`temperature` etc. are rejected on current Opus models).
- Flight/hotel tools return stub data for now — deterministic per input, labelled as stub in the payload; swap the handler bodies for real APIs without touching the harness.
- New tools: add a file under `src/tools/`, register in `src/tools/index.ts`, and cover behaviour in `test/agent.test.ts`-style tests with the stubbed client.
