import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface TripBooking {
  booked: boolean;
  /** Free-form detail, e.g. "EVA BR198, TPE->NRT, arrives 13:40" */
  details?: string;
}

/** Facts about the traveller's current trip, loaded from trip.json. */
export interface Trip {
  destination?: string;
  cities?: string[];
  dates?: { start?: string; end?: string };
  origin?: string;
  travellers?: number | null;
  bookings?: { flight?: TripBooking; hotel?: TripBooking };
  interests?: string[];
  notes?: string;
}

export const TRIP_FILE = path.join(process.cwd(), "trip.json");

/** Returns the trip profile, or null if trip.json doesn't exist. Parse errors propagate. */
export function loadTrip(file: string = TRIP_FILE): Trip | null {
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return JSON.parse(raw) as Trip;
}

export function saveTrip(trip: Trip, file: string = TRIP_FILE): void {
  writeFileSync(file, JSON.stringify(trip, null, 2) + "\n", "utf8");
}

/** A partial update to the trip — only the fields that changed. */
export interface TripPatch extends Omit<Partial<Trip>, "bookings"> {
  bookings?: { flight?: Partial<TripBooking>; hotel?: Partial<TripBooking> };
}

/** Deep-merges a patch into the current trip. Arrays are replaced, not appended. */
export function applyTripPatch(current: Trip, patch: TripPatch): Trip {
  const next: Trip = { ...current, ...patch, bookings: current.bookings, dates: current.dates };

  if (patch.dates) {
    next.dates = { ...current.dates, ...patch.dates };
  }
  if (patch.bookings) {
    next.bookings = { ...current.bookings };
    for (const key of ["flight", "hotel"] as const) {
      const bookingPatch = patch.bookings[key];
      if (bookingPatch) {
        const existing = current.bookings?.[key];
        next.bookings[key] = {
          booked: bookingPatch.booked ?? existing?.booked ?? false,
          details: bookingPatch.details ?? existing?.details,
        };
      }
    }
  }
  return next;
}

/** Renders the trip as a compact context block; empty fields are omitted. */
export function formatTripContext(trip: Trip): string {
  const lines: string[] = [];

  if (trip.destination) lines.push(`Destination: ${trip.destination}`);
  if (trip.cities?.length) lines.push(`Cities: ${trip.cities.join(", ")}`);

  const { start, end } = trip.dates ?? {};
  if (start || end) lines.push(`Dates: ${[start, end].filter(Boolean).join(" to ")}`);

  if (trip.origin) lines.push(`Origin: ${trip.origin}`);
  if (trip.travellers) lines.push(`Travellers: ${trip.travellers}`);

  const flight = trip.bookings?.flight;
  if (flight?.booked) {
    lines.push(`Flight: already booked${flight.details ? ` (${flight.details})` : ""}`);
  }
  const hotel = trip.bookings?.hotel;
  if (hotel?.booked) {
    lines.push(`Hotel: already booked${hotel.details ? ` (${hotel.details})` : ""}`);
  }

  if (trip.interests?.length) lines.push(`Interests: ${trip.interests.join(", ")}`);
  if (trip.notes) lines.push(`Notes: ${trip.notes}`);

  return lines.join("\n");
}
