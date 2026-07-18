import { describe, expect, it } from "vitest";
import { applyTripPatch, formatTripContext, loadTrip } from "../src/trip.js";

describe("loadTrip", () => {
  it("returns null when trip.json is missing", () => {
    expect(loadTrip("/nonexistent/trip.json")).toBeNull();
  });
});

describe("applyTripPatch", () => {
  it("merges nested dates and bookings without dropping existing fields", () => {
    const current = {
      destination: "Japan",
      dates: { start: "2026-11-02" },
      bookings: { flight: { booked: true, details: "BR198" } },
    };

    const next = applyTripPatch(current, {
      dates: { end: "2026-11-09" },
      bookings: { hotel: { booked: true, details: "Shinjuku" } },
    });

    expect(next.destination).toBe("Japan");
    expect(next.dates).toEqual({ start: "2026-11-02", end: "2026-11-09" });
    expect(next.bookings?.flight).toEqual({ booked: true, details: "BR198" });
    expect(next.bookings?.hotel).toEqual({ booked: true, details: "Shinjuku" });
  });

  it("keeps booked status when a patch only adds details", () => {
    const next = applyTripPatch(
      { bookings: { flight: { booked: true } } },
      { bookings: { flight: { details: "arrives 13:40" } } },
    );
    expect(next.bookings?.flight).toEqual({ booked: true, details: "arrives 13:40" });
  });

  it("replaces arrays instead of appending", () => {
    const next = applyTripPatch({ cities: ["Tokyo"] }, { cities: ["Tokyo", "Kyoto"] });
    expect(next.cities).toEqual(["Tokyo", "Kyoto"]);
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
