import { apiBaseUrl } from "../api";

export const HOME_AIRPORTS = ["MSO", "BZN"] as const;
export const AIRPORT_NAMES: Record<string, string> = { MSO: "Missoula", BZN: "Bozeman" };

export type Trip = {
  origin: string;
  destination: string;
  departDate: string; // YYYY-MM-DD
  returnDate: string;
  days: number;
  price: number; // round trip, per person, USD
  stops: number; // most stops in either direction
  airline: string | null;
  link: string | null;
};

export type Deal = {
  code: string;
  name: string;
  country: string | null;
  domestic: boolean;
  typical: number | null;
  byOrigin: Record<string, Trip | null>;
};

export type DealsResponse = { mode: "live" | "demo"; fetchedAt: string; origins: string[]; deals: Deal[] };

export type CalendarResponse = {
  mode: "live" | "demo";
  fetchedAt: string;
  code: string;
  name: string;
  country: string | null;
  domestic: boolean;
  typical: number | null;
  months: string[]; // YYYY-MM
  byOrigin: Record<string, Trip[]>;
};

export type TripFilters = { minDays: number; maxDays: number; nonstop: boolean };

function query(f: TripFilters, extra: Record<string, string> = {}) {
  return new URLSearchParams({
    origins: HOME_AIRPORTS.join(","),
    minDays: String(f.minDays),
    maxDays: String(f.maxDays),
    nonstop: f.nonstop ? "1" : "0",
    ...extra,
  }).toString();
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, { signal });
  } catch (e: any) {
    if (e?.name === "AbortError") throw e;
    throw new Error("Can't reach the price server. Is it running on your computer (cd server && npm start)?");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

export const fetchDeals = (f: TripFilters, signal?: AbortSignal) =>
  get<DealsResponse>(`/flights/deals?${query(f)}`, signal);

export const fetchCalendar = (destination: string, f: TripFilters, signal?: AbortSignal) =>
  get<CalendarResponse>(`/flights/calendar?${query(f, { destination })}`, signal);

// ---------- helpers ----------

/** Cheapest trip among the chosen airports. */
export function bestTrip(deal: Deal, airports: readonly string[]): Trip | null {
  let best: Trip | null = null;
  for (const a of airports) {
    const t = deal.byOrigin[a];
    if (t && (!best || t.price < best.price)) best = t;
  }
  return best;
}

/** How far below typical, in percent (positive = cheaper than usual). */
export function percentBelow(price: number, typical: number | null): number | null {
  if (!typical) return null;
  return Math.round(((typical - price) / typical) * 100);
}

export type DealLevel = "great" | "good" | null;
export const dealLevel = (pct: number | null): DealLevel =>
  pct == null ? null : pct >= 30 ? "great" : pct >= 10 ? "good" : null;

export const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];

export function shortDate(iso: string) {
  const [y, m, d] = parts(iso);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[dow]} ${MONTHS[m - 1]} ${d}`;
}

export function monthTitle(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${y}`;
}

export function stopsLabel(stops: number) {
  return stops === 0 ? "Nonstop" : stops === 1 ? "1 stop" : `${stops} stops`;
}

export type Travelers = { adults: number; children: number };

export function travelersLabel({ adults, children }: Travelers) {
  const a = `${adults} adult${adults === 1 ? "" : "s"}`;
  return children ? `${a}, ${children} ${children === 1 ? "child" : "children"}` : a;
}

/** A Google Flights search for this exact trip, so you can confirm the live price and book. */
export function googleFlightsUrl(trip: Trip, destinationName: string, travelers: Travelers, nonstop = false) {
  const q = `Flights from ${trip.origin} to ${destinationName} on ${trip.departDate} through ${trip.returnDate} ` +
    `for ${travelersLabel(travelers).replace(",", " and")}${nonstop ? " nonstop" : ""}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}&curr=USD`;
}
