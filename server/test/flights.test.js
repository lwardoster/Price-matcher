import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import {
  cheapestPerDay, createFlightService, demoMonth, fetchTravelpayoutsMonth, filterTrips, median,
  normalizeTicket, typicalPrice, upcomingMonths,
} from "../src/flights.js";
import { flightParams } from "../src/index.js";
import { placeInfo } from "../src/places.js";

const NOW = () => new Date("2026-12-18T12:00:00");

test("upcomingMonths rolls over the year", () => {
  assert.deepEqual(upcomingMonths("2026-12-18", 3), ["2026-12", "2027-01", "2027-02"]);
});

test("median", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
});

test("normalizeTicket reads a Travelpayouts round trip", () => {
  const t = normalizeTicket({
    origin: "MSO", destination: "LAS", origin_airport: "MSO", destination_airport: "LAS",
    price: 213.6, airline: "G4", flight_number: "123",
    departure_at: "2027-03-06T07:00:00-07:00", return_at: "2027-03-13T19:30:00-07:00",
    transfers: 0, return_transfers: 1, duration: 300, link: "/search/MSO0603LAS13031",
  }, "MSO");
  assert.deepEqual(t, {
    origin: "MSO", destination: "LAS", departDate: "2027-03-06", returnDate: "2027-03-13", days: 7,
    price: 214, stops: 1, airline: "G4", link: "https://www.aviasales.com/search/MSO0603LAS13031",
  });
  assert.equal(normalizeTicket({ destination: "LAS", price: 100, departure_at: "2027-03-06" }, "MSO"), null, "one-way");
  assert.equal(normalizeTicket({ destination: "LAS", price: "x", departure_at: "2027-03-06", return_at: "2027-03-08" }), null);
});

test("fetchTravelpayoutsMonth sends the token as a header and asks for US round trips", async () => {
  let seen;
  const fetchImpl = async (url, opts) => {
    seen = { url: new URL(url), opts };
    return { ok: true, json: async () => ({ success: true, data: [
      { destination: "DEN", price: 180, departure_at: "2027-01-10T08:00:00-07:00", return_at: "2027-01-14T08:00:00-07:00", transfers: 0, return_transfers: 0 },
      { destination: "DEN", price: 0 },
    ] }) };
  };
  const tickets = await fetchTravelpayoutsMonth({ origin: "BZN", month: "2027-01", token: "abc", fetchImpl });
  assert.equal(seen.opts.headers["X-Access-Token"], "abc");
  assert.equal(seen.url.pathname, "/aviasales/v3/prices_for_dates");
  assert.equal(seen.url.searchParams.get("one_way"), "false");
  assert.equal(seen.url.searchParams.get("currency"), "usd");
  assert.equal(seen.url.searchParams.get("destination"), null);
  assert.equal(seen.url.searchParams.has("token"), false, "token stays out of the URL");
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].origin, "BZN");
});

test("fetchTravelpayoutsMonth surfaces API errors", async () => {
  const fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({ success: false, error: "Unauthorized" }) });
  await assert.rejects(fetchTravelpayoutsMonth({ origin: "MSO", month: "2027-01", token: "bad", fetchImpl }), /Unauthorized/);
});

test("filters: trip length, nonstop, past dates", () => {
  const trips = [
    { departDate: "2026-12-10", days: 5, stops: 0, price: 1 },
    { departDate: "2027-01-10", days: 3, stops: 0, price: 2 },
    { departDate: "2027-01-10", days: 7, stops: 1, price: 3 },
    { departDate: "2027-01-11", days: 7, stops: 0, price: 4 },
  ];
  const today = "2026-12-18";
  assert.deepEqual(filterTrips(trips, { minDays: 5, maxDays: 9, today }).map((t) => t.price), [3, 4]);
  assert.deepEqual(filterTrips(trips, { minDays: 5, maxDays: 9, nonstop: true, today }).map((t) => t.price), [4]);
  assert.deepEqual(cheapestPerDay(trips.slice(1)).map((t) => t.price), [2, 4]);
});

test("typicalPrice needs enough data", () => {
  assert.equal(typicalPrice([200, 300], []), null);
  assert.equal(typicalPrice([200, 300], [250, 400]), 275);
});

test("demo fares are deterministic and in the future", () => {
  const a = demoMonth({ origin: "MSO", month: "2027-03", today: "2026-12-18" });
  const b = demoMonth({ origin: "MSO", month: "2027-03", today: "2026-12-18" });
  assert.deepEqual(a, b);
  assert.ok(a.length > 100);
  assert.ok(demoMonth({ origin: "MSO", month: "2026-12", today: "2026-12-18" }).every((t) => t.departDate > "2026-12-18"));
});

test("deals: cheapest per destination for each airport, sorted, with a typical price", async () => {
  const svc = createFlightService({ now: NOW });
  const res = await svc.deals({ origins: ["MSO", "BZN"], minDays: 5, maxDays: 9 });
  assert.equal(res.mode, "demo");
  assert.ok(res.deals.length > 10);
  const best = (d) => Math.min(...Object.values(d.byOrigin).filter(Boolean).map((t) => t.price));
  for (let i = 1; i < res.deals.length; i++) assert.ok(best(res.deals[i - 1]) <= best(res.deals[i]));
  const las = res.deals.find((d) => d.code === "LAS");
  assert.equal(las.name, "Las Vegas");
  assert.equal(las.domestic, true);
  assert.ok(las.typical > 0);
  for (const t of Object.values(las.byOrigin)) assert.ok(t.days >= 5 && t.days <= 9);
  assert.equal(res.deals.find((d) => d.code === "CUN").domestic, false);
});

test("calendar: one trip per day per airport, nonstop filter", async () => {
  const svc = createFlightService({ now: NOW });
  const res = await svc.calendar({ origins: ["MSO", "BZN"], destination: "DEN", minDays: 3, maxDays: 4, nonstop: true });
  assert.equal(res.name, "Denver");
  assert.equal(res.months.length, 6);
  for (const list of Object.values(res.byOrigin)) {
    assert.ok(list.length > 100);
    assert.equal(new Set(list.map((t) => t.departDate)).size, list.length);
    assert.ok(list.every((t) => t.stops === 0 && t.days <= 4));
  }
});

test("price history is saved and feeds typical prices", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "flights-"));
  const file = path.join(dir, "history.json");
  const svc = createFlightService({ historyFile: file, now: NOW });
  await svc.deals({ origins: ["MSO"], minDays: 2, maxDays: 16 });
  await svc.history.save();
  const saved = JSON.parse(await fs.readFile(file, "utf8"));
  assert.ok(saved["MSO-DEN"]["2026-12-18"] > 0);
  assert.equal((await svc.history.pricesFor(["MSO"], "DEN")).length, 1);
});

test("flightParams cleans the query", () => {
  const p = flightParams(new URLSearchParams("origins=bzn,xx,BZN&minDays=9&maxDays=3&nonstop=1"));
  assert.deepEqual(p, { origins: ["BZN"], minDays: 9, maxDays: 9, nonstop: true });
  assert.deepEqual(flightParams(new URLSearchParams("")).origins, ["MSO", "BZN"]);
});

test("placeInfo falls back to the code", () => {
  assert.deepEqual(placeInfo("ZZZ"), { name: "ZZZ", country: null, domestic: false });
  assert.equal(placeInfo("SJU").domestic, true);
});
