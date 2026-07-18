# travel-agent

Personal travel agent powered by Claude: a custom agent harness (model ↔ tool loop) + travel tools + CLI chat. TypeScript, ESM, Node 22+.

## Commands

- `npm run dev` — start the CLI chat (loads `.env` via `--env-file-if-exists`)
- `npm test` — vitest; tests stub the Anthropic client, no API key needed
- `npm run typecheck` — `tsc --noEmit`
- `npm run build` — compile `src/` to `dist/`

## Architecture

- `src/harness/agent.ts` — the core loop. Owns conversation history; per user turn it streams a model response, dispatches `tool_use` blocks to registered handlers (parallel, all results in one user message), resumes on `pause_turn`, and stops on `end_turn`/`max_tokens`/`refusal`. Guarded by `maxIterations`.
- `src/harness/types.ts` — `AgentTool` = `{ definition: Anthropic.Tool, handler }`. Handlers return strings; throwing becomes an `is_error` tool result.
- `src/tools/` — one file per tool, registered in `src/tools/index.ts`. `travelTools` are client-executed; `travelServerTools` (web search) run on Anthropic's side.
- `src/prompts/system.ts` — the persona. **Keep it frozen** (no timestamps/interpolation) — it carries a `cache_control` breakpoint for prompt caching.
- `src/config.ts` — model (`claude-opus-4-8` default), max tokens, effort, iteration cap; all env-overridable.
- `src/trip.ts` + `trip.json` — trip profile (destination, dates, what's already booked). The CLI injects it into the **first user message** as a `<trip-context>` block — never into the system prompt, which must stay frozen for caching. The prompt tells the model to treat it as ground truth and skip searches for already-booked items.

## Conventions

- Strict TypeScript, ESM with NodeNext — relative imports need the `.js` suffix.
- Use SDK types (`Anthropic.MessageParam`, `Anthropic.Tool`, `Anthropic.ToolUseBlock`, ...) — don't define parallel interfaces.
- Always stream (`client.messages.stream` + `finalMessage()`); adaptive thinking; no sampling params (`temperature` etc. are rejected on current Opus models).
- Flight/hotel tools return stub data for now — deterministic per input, labelled as stub in the payload; swap the handler bodies for real APIs without touching the harness.
- New tools: add a file under `src/tools/`, register in `src/tools/index.ts`, and cover behaviour in `test/agent.test.ts`-style tests with the stubbed client.
