import type { AgentTool } from "../harness/types.js";

const AIRLINES = ["EVA Air", "Japan Airlines", "Singapore Airlines"];

/**
 * Stub flight search. Deterministic per (origin, destination, date) so
 * repeated searches in one conversation agree with each other.
 * Replace the handler body with a real flight API (Amadeus, Duffel, ...) later.
 */
export const searchFlights: AgentTool = {
  definition: {
    name: "search_flights",
    description:
      "Search available flights between two cities on a date. Call this whenever the traveller wants flight options or prices — do not invent flight data.",
    input_schema: {
      type: "object",
      properties: {
        origin: {
          type: "string",
          description: "Departure city or IATA airport code, e.g. 'Taipei' or 'TPE'",
        },
        destination: {
          type: "string",
          description: "Arrival city or IATA airport code",
        },
        date: { type: "string", description: "Departure date, YYYY-MM-DD" },
        passengers: { type: "integer", description: "Number of travellers (default 1)" },
      },
      required: ["origin", "destination", "date"],
    },
  },
  handler: (input) => {
    const origin = String(input.origin ?? "");
    const destination = String(input.destination ?? "");
    const date = String(input.date ?? "");
    const passengers = Math.max(1, Number(input.passengers ?? 1));

    const seed = [...`${origin}${destination}${date}`.toLowerCase()].reduce(
      (acc, char) => acc + char.charCodeAt(0),
      0,
    );

    const flights = AIRLINES.map((airline, i) => {
      const departHour = 7 + ((seed + i * 5) % 13);
      const durationHours = 2 + ((seed + i * 3) % 11);
      const pricePerPerson = 120 + ((seed * (i + 3)) % 680);
      const code = airline
        .split(" ")
        .map((word) => word[0])
        .join("");
      return {
        airline,
        flight_no: `${code}${100 + ((seed + i * 37) % 800)}`,
        departs: `${date}T${String(departHour).padStart(2, "0")}:${(seed + i) % 2 ? "30" : "00"}`,
        duration_hours: durationHours,
        price_usd_per_person: pricePerPerson,
        total_price_usd: pricePerPerson * passengers,
      };
    });

    return JSON.stringify(
      { origin, destination, date, passengers, note: "Stub data — not live fares", flights },
      null,
      2,
    );
  },
};
