// Personal travel app frontend: trip profile, itineraries, streaming agent chat.

const $ = (id) => document.getElementById(id);

// ---- Trip profile ---------------------------------------------------------

let currentTrip = {};

async function loadTrip() {
  currentTrip = await (await fetch("/api/trip")).json();
  renderTrip();
}

function renderTrip() {
  const t = currentTrip;
  $("trip-headline").textContent = t.destination ? `Trip to ${t.destination}` : "Your trip";

  const rows = [];
  const add = (label, value) => value && rows.push([label, value]);
  add("Destination", t.destination);
  add("Cities", (t.cities || []).join(", "));
  const dates = [t.dates?.start, t.dates?.end].filter(Boolean).join(" → ");
  add("Dates", dates);
  add("Origin", t.origin);
  add("Travellers", t.travellers);
  const booking = (b) => b?.booked && ("Booked" + (b.details ? ` — ${b.details}` : ""));
  add("Flight", booking(t.bookings?.flight));
  add("Hotel", booking(t.bookings?.hotel));
  add("Interests", (t.interests || []).join(", "));
  add("Notes", t.notes);

  $("trip-view").innerHTML = rows
    .map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(String(value))}</dd></div>`)
    .join("");
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Edit form
$("edit-trip").addEventListener("click", () => {
  const form = $("trip-form");
  const t = currentTrip;
  form.destination.value = t.destination || "";
  form.cities.value = (t.cities || []).join(", ");
  form.start.value = t.dates?.start || "";
  form.end.value = t.dates?.end || "";
  form.origin.value = t.origin || "";
  form.travellers.value = t.travellers || "";
  form.flight_booked.checked = !!t.bookings?.flight?.booked;
  form.flight_details.value = t.bookings?.flight?.details || "";
  form.hotel_booked.checked = !!t.bookings?.hotel?.booked;
  form.hotel_details.value = t.bookings?.hotel?.details || "";
  form.interests.value = (t.interests || []).join(", ");
  form.notes.value = t.notes || "";
  form.hidden = false;
  $("trip-view").hidden = true;
});

$("cancel-edit").addEventListener("click", () => {
  $("trip-form").hidden = true;
  $("trip-view").hidden = false;
});

$("trip-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const list = (value) => value.split(",").map((s) => s.trim()).filter(Boolean);
  const trip = {
    destination: form.destination.value.trim(),
    cities: list(form.cities.value),
    dates: { start: form.start.value, end: form.end.value },
    origin: form.origin.value.trim(),
    travellers: form.travellers.value ? Number(form.travellers.value) : null,
    bookings: {
      flight: { booked: form.flight_booked.checked, details: form.flight_details.value.trim() },
      hotel: { booked: form.hotel_booked.checked, details: form.hotel_details.value.trim() },
    },
    interests: list(form.interests.value),
    notes: form.notes.value.trim(),
  };
  currentTrip = await (
    await fetch("/api/trip", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(trip),
    })
  ).json();
  form.hidden = true;
  $("trip-view").hidden = false;
  renderTrip();
});

// ---- Itineraries ----------------------------------------------------------

async function loadItineraries() {
  const items = await (await fetch("/api/itineraries")).json();
  const listEl = $("itinerary-list");
  if (items.length === 0) {
    listEl.innerHTML = '<li class="muted">Nothing saved yet — plan with the agent.</li>';
    return;
  }
  listEl.innerHTML = items
    .map(({ slug }) => `<li><a data-slug="${slug}">${slug.replaceAll("-", " ")}</a></li>`)
    .join("");
  for (const link of listEl.querySelectorAll("a")) {
    link.addEventListener("click", async () => {
      const markdown = await (await fetch(`/api/itineraries/${link.dataset.slug}`)).text();
      const view = $("itinerary-view");
      view.textContent = markdown;
      view.hidden = false;
    });
  }
}

// ---- Chat -----------------------------------------------------------------

function addMessage(role, text = "") {
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  el.textContent = text;
  $("messages").appendChild(el);
  el.scrollIntoView({ block: "end" });
  return el;
}

$("chat-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("chat-input");
  const message = input.value.trim();
  if (!message) return;
  input.value = "";
  $("chat-send").disabled = true;

  addMessage("user", message);
  const agentEl = addMessage("agent", "…");
  let received = "";

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    if (!response.ok) {
      const { error } = await response.json().catch(() => ({ error: response.statusText }));
      throw new Error(error);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf("\n\n")) !== -1) {
        const chunk = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const line = chunk.split("\n").find((l) => l.startsWith("data: "));
        if (!line) continue;
        const eventData = JSON.parse(line.slice(6));
        if (eventData.type === "text") {
          received += eventData.delta;
          agentEl.textContent = received;
          agentEl.scrollIntoView({ block: "end" });
        } else if (eventData.type === "error") {
          throw new Error(eventData.message);
        }
      }
    }
    if (!received) agentEl.textContent = "(no text response)";
  } catch (error) {
    agentEl.remove();
    addMessage("error", `Error: ${error.message}`);
  } finally {
    $("chat-send").disabled = false;
    input.focus();
    // The agent may have updated the trip or saved an itinerary mid-turn.
    loadTrip();
    loadItineraries();
  }
});

$("reset-chat").addEventListener("click", async () => {
  await fetch("/api/chat/reset", { method: "POST" });
  $("messages").innerHTML = "";
  addMessage("agent", "Fresh start — what shall we plan?");
});

// ---- Init -----------------------------------------------------------------

loadTrip();
loadItineraries();
