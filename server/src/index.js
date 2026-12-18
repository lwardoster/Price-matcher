import http from "node:http";
import { fileURLToPath } from "node:url";
import { createFlightService, HOME_AIRPORTS } from "./flights.js";
import { searchDemo, searchSerpApi } from "./providers.js";

const PORT = Number(process.env.PORT ?? 3001);
const API_KEY = process.env.SERPAPI_KEY?.trim() || "";
const COUNTRY = process.env.COUNTRY ?? "us";
const LANGUAGE = process.env.LANGUAGE ?? "en";
const CACHE_MS = 15 * 60 * 1000; // re-use results for 15 min to save API credits

const TRAVELPAYOUTS_TOKEN = process.env.TRAVELPAYOUTS_TOKEN?.trim() || "";

const cache = new Map();

export const flights = createFlightService({
  token: TRAVELPAYOUTS_TOKEN,
  historyFile: fileURLToPath(new URL("../data/flight-history.json", import.meta.url)),
});

/** Read the shared flight filters from the query string. */
export function flightParams(params) {
  const origins = (params.get("origins") ?? HOME_AIRPORTS.join(","))
    .split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{3}$/.test(s));
  const int = (name, fallback) => {
    const n = Number.parseInt(params.get(name) ?? "", 10);
    return Number.isFinite(n) ? Math.min(Math.max(n, 1), 30) : fallback;
  };
  const minDays = int("minDays", 2);
  const maxDays = Math.max(int("maxDays", 16), minDays);
  return { origins: origins.length ? [...new Set(origins)].slice(0, 4) : HOME_AIRPORTS, minDays, maxDays, nonstop: params.get("nonstop") === "1" };
}

export async function search(query, { apiKey = API_KEY } = {}) {
  const key = query.trim().toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;

  const mode = apiKey ? "live" : "demo";
  const offers = apiKey
    ? await searchSerpApi(query, { apiKey, country: COUNTRY, language: LANGUAGE })
    : searchDemo(query);

  offers.sort((a, b) => a.total - b.total);
  const data = { query, mode, fetchedAt: new Date().toISOString(), offers };
  cache.set(key, { at: Date.now(), data });
  return data;
}

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(body));
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/health") return send(res, 200, { ok: true, mode: API_KEY ? "live" : "demo", flights: flights.mode });
  if (url.pathname === "/flights/deals" || url.pathname === "/flights/calendar") return handleFlights(url, res);
  if (url.pathname !== "/search") return send(res, 404, { error: "Not found" });

  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 2) return send(res, 400, { error: "Type at least 2 characters" });
  if (q.length > 150) return send(res, 400, { error: "Search is too long" });

  try {
    send(res, 200, await search(q));
  } catch (err) {
    console.error(err);
    send(res, 502, { error: "Couldn't reach the price service. Try again in a moment." });
  }
});

async function handleFlights(url, res) {
  const params = flightParams(url.searchParams);
  try {
    if (url.pathname === "/flights/deals") return send(res, 200, await flights.deals(params));
    const destination = (url.searchParams.get("destination") ?? "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(destination)) return send(res, 400, { error: "Pick a destination" });
    return send(res, 200, await flights.calendar({ ...params, destination }));
  } catch (err) {
    console.error(err);
    send(res, 502, { error: "Couldn't reach the flight price service. Try again in a moment." });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Price Matcher API on http://localhost:${PORT} (${API_KEY ? "LIVE prices" : "DEMO mode - set SERPAPI_KEY for real prices"})`);
    console.log(`Flights: ${TRAVELPAYOUTS_TOKEN ? "LIVE fares from Travelpayouts" : "DEMO fares - set TRAVELPAYOUTS_TOKEN for real ones"}`);
  });
}
