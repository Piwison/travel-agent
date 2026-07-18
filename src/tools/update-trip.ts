import type { AgentTool } from "../harness/types.js";
import { applyTripPatch, formatTripContext, loadTrip, saveTrip, type TripPatch } from "../trip.js";

const bookingSchema = {
  type: "object" as const,
  properties: {
    booked: { type: "boolean" },
    details: { type: "string", description: "Free-form details, e.g. flight number and times" },
  },
};

/** Lets the agent keep trip.json current as the traveller shares new facts. */
export const updateTrip: AgentTool = {
  definition: {
    name: "update_trip",
    description:
      "Update the traveller's stored trip profile when they share new facts — dates, cities, flight or hotel details, interests. Pass only the fields that changed; they are merged into the existing profile. The web app displays this profile, so keep it current.",
    input_schema: {
      type: "object",
      properties: {
        destination: { type: "string" },
        cities: { type: "array", items: { type: "string" } },
        dates: {
          type: "object",
          properties: {
            start: { type: "string", description: "YYYY-MM-DD" },
            end: { type: "string", description: "YYYY-MM-DD" },
          },
        },
        origin: { type: "string" },
        travellers: { type: "integer" },
        bookings: {
          type: "object",
          properties: { flight: bookingSchema, hotel: bookingSchema },
        },
        interests: { type: "array", items: { type: "string" } },
        notes: { type: "string" },
      },
    },
  },
  handler: (input) => {
    const current = loadTrip() ?? {};
    const next = applyTripPatch(current, input as TripPatch);
    saveTrip(next);
    return `Trip profile updated. Current state:\n${formatTripContext(next)}`;
  },
};
