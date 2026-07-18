import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server.js";

let server: Server;
let base: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

describe("web app API", () => {
  it("serves the trip profile", async () => {
    const response = await fetch(`${base}/api/trip`);
    expect(response.status).toBe(200);
    const trip = await response.json();
    expect(trip.destination).toBe("Japan");
    expect(trip.bookings.flight.booked).toBe(true);
    expect(trip.bookings.hotel.booked).toBe(true);
  });

  it("lists itineraries (empty is fine)", async () => {
    const response = await fetch(`${base}/api/itineraries`);
    expect(response.status).toBe(200);
    expect(Array.isArray(await response.json())).toBe(true);
  });

  it("rejects path-traversal itinerary slugs", async () => {
    const response = await fetch(`${base}/api/itineraries/..%2Fsecrets`);
    expect([400, 404]).toContain(response.status);
  });

  it("rejects chat requests without a message", async () => {
    const response = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(response.status).toBe(400);
  });

  it("serves the frontend", async () => {
    const response = await fetch(`${base}/`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Personal Travel App");
  });
});
