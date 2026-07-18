import { describe, expect, it } from "vitest";
import { formatTripContext, loadTrip } from "../src/trip.js";

describe("loadTrip", () => {
  it("returns null when trip.json is missing", () => {
    expect(loadTrip("/nonexistent/trip.json")).toBeNull();
  });
});

describe("formatTripContext", () => {
  it("renders booked flight and hotel as settled facts", () => {
    const context = formatTripContext({
      destination: "Japan",
      bookings: {
        flight: { booked: true },
        hotel: { booked: true, details: "Shinjuku, 5 nights" },
      },
    });

    expect(context).toBe(
      [
        "Destination: Japan",
        "Flight: already booked",
        "Hotel: already booked (Shinjuku, 5 nights)",
      ].join("\n"),
    );
  });

  it("omits empty and unset fields", () => {
    const context = formatTripContext({
      destination: "Japan",
      cities: [],
      dates: { start: "", end: "" },
      origin: "",
      travellers: null,
      bookings: { flight: { booked: false } },
      interests: [],
      notes: "",
    });

    expect(context).toBe("Destination: Japan");
  });

  it("joins dates and lists readably", () => {
    const context = formatTripContext({
      destination: "Japan",
      cities: ["Tokyo", "Kyoto"],
      dates: { start: "2026-11-02", end: "2026-11-09" },
      travellers: 2,
      interests: ["food", "temples"],
    });

    expect(context).toContain("Cities: Tokyo, Kyoto");
    expect(context).toContain("Dates: 2026-11-02 to 2026-11-09");
    expect(context).toContain("Travellers: 2");
    expect(context).toContain("Interests: food, temples");
  });
});
