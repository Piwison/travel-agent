import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AgentTool } from "../harness/types.js";

/** Where confirmed itineraries are written (git-ignored). */
export const ITINERARY_DIR = path.join(process.cwd(), "itineraries");

export const saveItinerary: AgentTool = {
  definition: {
    name: "save_itinerary",
    description:
      "Save a finalized trip itinerary as a markdown file. Call this once the traveller confirms the plan; pass the complete itinerary as markdown.",
    input_schema: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Short trip title, e.g. 'Tokyo, 5 days, April 2027'",
        },
        markdown: {
          type: "string",
          description: "Complete itinerary as a markdown document",
        },
      },
      required: ["title", "markdown"],
    },
  },
  handler: async (input) => {
    const title = String(input.title ?? "itinerary");
    const markdown = String(input.markdown ?? "");
    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "itinerary";

    await mkdir(ITINERARY_DIR, { recursive: true });
    const file = path.join(ITINERARY_DIR, `${slug}.md`);
    await writeFile(file, markdown, "utf8");
    return `Itinerary saved to ${file}`;
  },
};
