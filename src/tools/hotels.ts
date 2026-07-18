import type { AgentTool } from "../harness/types.js";

const HOTELS = [
  { name: "Grand Plaza", stars: 5, area: "city centre" },
  { name: "Riverside Boutique", stars: 4, area: "old town" },
  { name: "Nomad Hostel & Lofts", stars: 3, area: "station district" },
];

/**
 * Stub hotel search, deterministic per (city, check_in). Replace the handler
 * with a real inventory API (Booking.com, Expedia Rapid, ...) later.
 */
export const searchHotels: AgentTool = {
  definition: {
    name: "search_hotels",
    description:
      "Search hotels in a city for a date range. Call this whenever the traveller wants accommodation options or prices — do not invent hotel data.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string", description: "Destination city" },
        check_in: { type: "string", description: "Check-in date, YYYY-MM-DD" },
        check_out: { type: "string", description: "Check-out date, YYYY-MM-DD" },
        guests: { type: "integer", description: "Number of guests (default 1)" },
      },
      required: ["city", "check_in", "check_out"],
    },
  },
  handler: (input) => {
    const city = String(input.city ?? "");
    const checkIn = String(input.check_in ?? "");
    const checkOut = String(input.check_out ?? "");
    const guests = Math.max(1, Number(input.guests ?? 1));

    const seed = [...`${city}${checkIn}`.toLowerCase()].reduce(
      (acc, char) => acc + char.charCodeAt(0),
      0,
    );

    const nights = Math.max(
      1,
      Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000) || 1,
    );

    const hotels = HOTELS.map((hotel, i) => {
      const perNight = 45 + hotel.stars * 30 + ((seed * (i + 2)) % 90);
      return {
        name: `${hotel.name} ${city}`,
        stars: hotel.stars,
        area: hotel.area,
        rating: Math.round((3.7 + ((seed + i) % 13) / 10) * 10) / 10,
        price_usd_per_night: perNight,
        total_price_usd: perNight * nights,
      };
    });

    return JSON.stringify(
      {
        city,
        check_in: checkIn,
        check_out: checkOut,
        nights,
        guests,
        note: "Stub data — not live availability",
        hotels,
      },
      null,
      2,
    );
  },
};
