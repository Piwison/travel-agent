import type Anthropic from "@anthropic-ai/sdk";
import type { AgentTool } from "../harness/types.js";
import { searchFlights } from "./flights.js";
import { searchHotels } from "./hotels.js";
import { saveItinerary } from "./itinerary.js";
import { updateTrip } from "./update-trip.js";

/** Client-executed tools: the harness runs each handler and returns the result to Claude. */
export const travelTools: AgentTool[] = [searchFlights, searchHotels, saveItinerary, updateTrip];

/** Server-executed tools: run on Anthropic's infrastructure, no handler needed. */
export const travelServerTools: Anthropic.Messages.ToolUnion[] = [
  { type: "web_search_20260209", name: "web_search", max_uses: 5 },
];
