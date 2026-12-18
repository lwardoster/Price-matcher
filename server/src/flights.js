// Cheap round-trip flights from home airports.
//
// Live prices come from the free Travelpayouts (Aviasales) Data API. Those prices are cached from
// recent searches people made on Aviasales, so they are a guide, not a quote: the app sends you to
// Google Flights to confirm. Without a token the server makes up deterministic demo fares.

import fs from "node:fs/promises";
import path from "node:path";
import { placeInfo } from "./places.js";

export const HOME_AIRPORTS = ["MSO", "BZN"];
export const MONTHS_AHEAD = 6;
const API = "https://api.travelpayouts.com";
const CACHE_MS = 60 * 60 * 1000; // Travelpayouts data changes slowly; re-use it for an hour
const HISTORY_DAYS = 180;

// ---------- dates ----------

export const isoDate = (d) => d.toISOString().slice(0, 10);
const addDays = (iso, n) => isoDate(new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000));
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Today's date where the server runs (not UTC), as YYYY-MM-DD. */
export function localToday(now = new Date()) {
  return isoDate(new Date(now.getTime() - now.getTimezoneOffset() * 60000));
}

/** ["2026-12", "2027-01", ...] starting with today's month. */
export function upcomingMonths(today, count = MONTHS_AHEAD) {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return isoDate(d).slice(0, 7);
  });
}

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// ---------- Travelpayouts ----------

/** Turn one Travelpayouts ticket into our shape, or null if it's not a usable round trip. */
export function normalizeTicket(t, origin) {
  const price = Number(t?.price);
  const departDate = typeof t?.departure_at === "string" ? t.departure_at.slice(0, 10) : null;
  const returnDate = typeof t?.return_at === "string" ? t.return_at.slice(0, 10) : null;
  const destination = t?.destination;
  if (!Number.isFinite(price) || price <= 0 || !departDate || !returnDate || !destination) return null;
  const days = daysBetween(departDate, returnDate);
  if (!(days >= 1)) return null;
  return {
    origin: origin ?? t.origin,
    destination,
    departDate,
    returnDate,
    days,
    price: Math.round(price),
    stops: Math.max(Number(t.transfers) || 0, Number(t.return_transfers) || 0),
    airline: t.airline ?? null,
    link: typeof t.link === "string" && t.link ? `https://www.aviasales.com${t.link}` : null,
  };
}

export async function fetchTravelpayoutsMonth({ origin, destination, month, token, fetchImpl = fetch }) {
  const params = new URLSearchParams({
    origin,
    departure_at: month,
    one_way: "false",
    direct: "false",
    sorting: "price",
    unique: "false",
    limit: "1000",
    page: "1",
    currency: "usd",
    market: "us",
  });
  if (destination) params.set("destination", destination);
  const res = await fetchImpl(`${API}/aviasales/v3/prices_for_dates?${params}`, {
    headers: { "X-Access-Token": token, "Accept-Encoding": "gzip, deflate" },
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(`Travelpayouts error: ${json.error ?? json.message ?? res.status}`);
  }
  return (json.data ?? []).map((t) => normalizeTicket(t, origin)).filter(Boolean);
}

/** Optional full city list (code -> [name, country]) so live results show names, not codes. */
let cityNames = new Map();
let cityNamesLoaded = false;
export async function loadCityNames({ fetchImpl = fetch } = {}) {
  if (cityNamesLoaded) return cityNames;
  cityNamesLoaded = true;
  try {
    const res = await fetchImpl(`${API}/data/en/cities.json`, { signal: AbortSignal.timeout(20000) });
    const list = await res.json();
    if (Array.isArray(list)) {
      for (const c of list) {
        const name = c?.name_translations?.en ?? c?.name;
        if (c?.code && name) cityNames.set(c.code, [name, c.country_code ?? null]);
      }
    }
  } catch (err) {
    console.warn("Couldn't load city names (codes will be shown instead):", err.message);
  }
  return cityNames;
}

// ---------- demo fares ----------

function hash(str) {
  let h = 2166136261;
  for (const ch of str) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Rough per-person round-trip fares from Montana, for demo mode only.
const DEMO_DESTINATIONS = {
  DEN: 220, SEA: 240, SLC: 230, PHX: 260, LAS: 210, LAX: 280, SFO: 300, SAN: 290, PDX: 250,
  MSP: 270, CHI: 310, DFW: 320, AUS: 340, BNA: 360, MSY: 380, ATL: 380, ORL: 350, MIA: 420,
  NYC: 420, BOS: 440, WAS: 410, HNL: 620, OGG: 650, ANC: 480, CUN: 560, SJD: 540, PVR: 580,
  YVR: 380, LIR: 690, LON: 1050, PAR: 1100, ROM: 1150, TYO: 1250,
};
const DEMO_NONSTOP = {
  MSO: new Set(["DEN", "SEA", "SLC", "PHX", "LAS", "LAX", "SFO", "MSP", "CHI", "DFW", "SAN", "PDX"]),
  BZN: new Set(["DEN", "SEA", "SLC", "PHX", "LAS", "LAX", "SFO", "MSP", "CHI", "DFW", "SAN", "PDX", "ATL", "NYC", "AUS", "BNA"]),
};
const DEMO_LENGTHS = [3, 4, 5, 7, 8, 10, 14];
const DEMO_SEASON = [1.0, 0.85, 1.05, 0.95, 0.95, 1.2, 1.25, 1.15, 0.9, 0.88, 0.92, 1.15]; // Jan..Dec
const DEMO_AIRLINES = ["DL", "UA", "AS", "AA", "G4", "WN"];

/** Deterministic fake round trips departing in `month`, so the app works before you have a token. */
export function demoMonth({ origin, destination, month, today }) {
  const dests = destination ? [destination].filter((d) => DEMO_DESTINATIONS[d]) : Object.keys(DEMO_DESTINATIONS);
  const out = [];
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const originFactor = origin === "BZN" ? 0.93 : 1;
  for (let day = 1; day <= daysInMonth; day++) {
    const departDate = `${month}-${String(day).padStart(2, "0")}`;
    if (departDate <= today) continue;
    const dow = new Date(departDate + "T00:00:00Z").getUTCDay();
    const dowFactor = dow === 2 || dow === 3 ? 0.88 : dow === 5 || dow === 0 ? 1.1 : 1;
    for (const dest of dests) {
      const routeFactor = 0.9 + (hash(origin + dest) % 25) / 100; // some routes cheaper from MSO
      for (const days of DEMO_LENGTHS) {
        const key = `${origin}${dest}${departDate}${days}`;
        const noise = 0.92 + (hash(key) % 25) / 100;
        const sale = hash(dest + departDate) % 19 === 0 ? 0.7 : 1;
        const nonstop = DEMO_NONSTOP[origin]?.has(dest) && hash(key + "n") % 10 < 7;
        const lengthFactor = 0.9 + Math.min(days, 14) / 70;
        const price = DEMO_DESTINATIONS[dest] * originFactor * routeFactor * DEMO_SEASON[m - 1] *
          dowFactor * noise * sale * lengthFactor * (nonstop ? 1.08 : 1);
        out.push({
          origin,
          destination: dest,
          departDate,
          returnDate: addDays(departDate, days),
          days,
          price: Math.round(price),
          stops: nonstop ? 0 : 1 + (hash(key + "s") % 4 === 0 ? 1 : 0),
          airline: DEMO_AIRLINES[hash(key + "a") % DEMO_AIRLINES.length],
          link: null,
        });
      }
    }
  }
  return out;
}

// ---------- price history (for "typical price") ----------

export class PriceHistory {
  constructor(file) {
    this.file = file;
    this.data = null;
    this.saveTimer = null;
  }
  async load() {
    if (this.data) return this.data;
    try {
      this.data = JSON.parse(await fs.readFile(this.file, "utf8"));
    } catch {
      this.data = {};
    }
    return this.data;
  }
  /** Remember today's middle price per route so "typical" gets better the more you browse. */
  async record(tickets, today) {
    if (!this.file) return;
    const data = await this.load();
    const byRoute = new Map();
    for (const t of tickets) {
      const k = `${t.origin}-${t.destination}`;
      if (!byRoute.has(k)) byRoute.set(k, []);
      byRoute.get(k).push(t.price);
    }
    const cutoff = addDays(today, -HISTORY_DAYS);
    for (const [k, prices] of byRoute) {
      const route = (data[k] ??= {});
      const mid = Math.round(median(prices));
      route[today] = route[today] ? Math.round((route[today] + mid) / 2) : mid;
      for (const day of Object.keys(route)) if (day < cutoff) delete route[day];
    }
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 2000);
    this.saveTimer.unref?.();
  }
  async save() {
    if (!this.file || !this.data) return;
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(this.data));
  }
  /** Daily middle prices recorded for a destination from any of the given origins. */
  async pricesFor(origins, destination) {
    const data = await this.load();
    return origins.flatMap((o) => Object.values(data[`${o}-${destination}`] ?? {}));
  }
}

// ---------- the service ----------

export function filterTrips(tickets, { minDays = 1, maxDays = 30, nonstop = false, today }) {
  return tickets.filter((t) =>
    t.departDate > today && t.days >= minDays && t.days <= maxDays && (!nonstop || t.stops === 0));
}

/** One trip per departure date (the cheapest), sorted by date. */
export function cheapestPerDay(tickets) {
  const best = new Map();
  for (const t of tickets) {
    const cur = best.get(t.departDate);
    if (!cur || t.price < cur.price) best.set(t.departDate, t);
  }
  return [...best.values()].sort((a, b) => a.departDate.localeCompare(b.departDate));
}

/**
 * "Typical" fare: the middle of the cheapest-per-day fares we can see now plus past days' records.
 * Needs a handful of data points, otherwise null (no deal badge rather than a misleading one).
 */
export function typicalPrice(dailyPrices, historyPrices) {
  const samples = [...dailyPrices, ...historyPrices];
  return samples.length >= 4 ? Math.round(median(samples)) : null;
}

export function createFlightService({ token = "", historyFile = null, fetchImpl = fetch, now = () => new Date() } = {}) {
  const mode = token ? "live" : "demo";
  const cache = new Map();
  const history = new PriceHistory(historyFile);

  async function month(origin, destination, m, today) {
    const key = `${origin}|${destination ?? "*"}|${m}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.tickets;
    const tickets = token
      ? await fetchTravelpayoutsMonth({ origin, destination, month: m, token, fetchImpl })
      : demoMonth({ origin, destination, month: m, today });
    cache.set(key, { at: Date.now(), tickets });
    return tickets;
  }

  async function allTickets(origins, destination, today) {
    const jobs = [];
    for (const o of origins) for (const m of upcomingMonths(today)) jobs.push([o, m]);
    // a few at a time, to be gentle with the free API
    const results = [];
    for (let i = 0; i < jobs.length; i += 4) {
      const batch = await Promise.all(jobs.slice(i, i + 4).map(([o, m]) => month(o, destination, m, today)));
      results.push(...batch.flat());
    }
    return results.filter((t) => t.destination !== t.origin && !origins.includes(t.destination));
  }

  async function names() {
    return token ? loadCityNames({ fetchImpl }) : new Map();
  }

  /** Cheapest trip to every destination, per home airport. */
  async function deals({ origins = HOME_AIRPORTS, minDays, maxDays, nonstop }) {
    const today = localToday(now());
    const [tickets, extra] = await Promise.all([allTickets(origins, null, today), names()]);
    await history.record(filterTrips(tickets, { today }), today);
    const trips = filterTrips(tickets, { minDays, maxDays, nonstop, today });

    const byDest = new Map();
    for (const t of trips) {
      if (!byDest.has(t.destination)) byDest.set(t.destination, []);
      byDest.get(t.destination).push(t);
    }
    const out = [];
    for (const [code, list] of byDest) {
      const byOrigin = {};
      for (const o of origins) {
        const mine = list.filter((t) => t.origin === o);
        byOrigin[o] = mine.length ? mine.reduce((a, b) => (b.price < a.price ? b : a)) : null;
      }
      const daily = origins.flatMap((o) => cheapestPerDay(list.filter((t) => t.origin === o)).map((t) => t.price));
      out.push({
        code,
        ...placeInfo(code, extra),
        typical: typicalPrice(daily, await history.pricesFor(origins, code)),
        byOrigin,
      });
    }
    const best = (d) => Math.min(...Object.values(d.byOrigin).filter(Boolean).map((t) => t.price));
    out.sort((a, b) => best(a) - best(b));
    return { mode, fetchedAt: now().toISOString(), origins, deals: out };
  }

  /** Cheapest trip for each departure date to one destination, per home airport. */
  async function calendar({ origins = HOME_AIRPORTS, destination, minDays, maxDays, nonstop }) {
    const today = localToday(now());
    const [tickets, extra] = await Promise.all([allTickets(origins, destination, today), names()]);
    const route = tickets.filter((t) => t.destination === destination);
    await history.record(filterTrips(route, { today }), today);
    const trips = filterTrips(route, { minDays, maxDays, nonstop, today });
    const byOrigin = {};
    for (const o of origins) byOrigin[o] = cheapestPerDay(trips.filter((t) => t.origin === o));
    const daily = Object.values(byOrigin).flat().map((t) => t.price);
    return {
      mode,
      fetchedAt: now().toISOString(),
      code: destination,
      ...placeInfo(destination, extra),
      typical: typicalPrice(daily, await history.pricesFor(origins, destination)),
      months: upcomingMonths(today),
      byOrigin,
    };
  }

  return { mode, deals, calendar, history };
}
