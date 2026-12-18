// Names and countries for destination codes. Travelpayouts returns city codes (NYC, CHI, ORL...),
// so this table maps the common ones. Live mode also loads the full city list from Travelpayouts
// (see loadCityNames in flights.js); this table is the fallback and what demo mode uses.

export const PLACES = {
  // Montana
  MSO: ["Missoula", "US"],
  BZN: ["Bozeman", "US"],
  // US West & Mountain
  DEN: ["Denver", "US"],
  SEA: ["Seattle", "US"],
  SLC: ["Salt Lake City", "US"],
  PHX: ["Phoenix", "US"],
  LAS: ["Las Vegas", "US"],
  LAX: ["Los Angeles", "US"],
  SFO: ["San Francisco", "US"],
  SAN: ["San Diego", "US"],
  SJC: ["San Jose", "US"],
  OAK: ["Oakland", "US"],
  SMF: ["Sacramento", "US"],
  SNA: ["Orange County", "US"],
  PSP: ["Palm Springs", "US"],
  PDX: ["Portland, OR", "US"],
  BOI: ["Boise", "US"],
  GEG: ["Spokane", "US"],
  TUS: ["Tucson", "US"],
  ABQ: ["Albuquerque", "US"],
  RNO: ["Reno", "US"],
  ANC: ["Anchorage", "US"],
  HNL: ["Honolulu", "US"],
  OGG: ["Maui", "US"],
  KOA: ["Kona", "US"],
  LIH: ["Kauai", "US"],
  // US Central
  MSP: ["Minneapolis", "US"],
  CHI: ["Chicago", "US"],
  DFW: ["Dallas", "US"],
  HOU: ["Houston", "US"],
  AUS: ["Austin", "US"],
  SAT: ["San Antonio", "US"],
  MCI: ["Kansas City", "US"],
  STL: ["St. Louis", "US"],
  OMA: ["Omaha", "US"],
  BNA: ["Nashville", "US"],
  MSY: ["New Orleans", "US"],
  DTT: ["Detroit", "US"],
  MKE: ["Milwaukee", "US"],
  // US East
  ATL: ["Atlanta", "US"],
  ORL: ["Orlando", "US"],
  MIA: ["Miami", "US"],
  FLL: ["Fort Lauderdale", "US"],
  TPA: ["Tampa", "US"],
  RSW: ["Fort Myers", "US"],
  JAX: ["Jacksonville", "US"],
  NYC: ["New York", "US"],
  WAS: ["Washington, DC", "US"],
  BOS: ["Boston", "US"],
  PHL: ["Philadelphia", "US"],
  CLT: ["Charlotte", "US"],
  RDU: ["Raleigh", "US"],
  CHS: ["Charleston", "US"],
  SAV: ["Savannah", "US"],
  PIT: ["Pittsburgh", "US"],
  BWI: ["Baltimore", "US"],
  SJU: ["San Juan, Puerto Rico", "PR"],
  // Canada
  YVR: ["Vancouver", "CA"],
  YYC: ["Calgary", "CA"],
  YEA: ["Edmonton", "CA"],
  YTO: ["Toronto", "CA"],
  YMQ: ["Montreal", "CA"],
  // Mexico, Central America & Caribbean
  CUN: ["Cancún", "MX"],
  SJD: ["Los Cabos", "MX"],
  PVR: ["Puerto Vallarta", "MX"],
  MEX: ["Mexico City", "MX"],
  MZT: ["Mazatlán", "MX"],
  GDL: ["Guadalajara", "MX"],
  LIR: ["Liberia, Costa Rica", "CR"],
  SJO: ["San José, Costa Rica", "CR"],
  NAS: ["Nassau", "BS"],
  MBJ: ["Montego Bay", "JM"],
  PUJ: ["Punta Cana", "DO"],
  AUA: ["Aruba", "AW"],
  // Europe & beyond
  LON: ["London", "GB"],
  PAR: ["Paris", "FR"],
  ROM: ["Rome", "IT"],
  BCN: ["Barcelona", "ES"],
  MAD: ["Madrid", "ES"],
  DUB: ["Dublin", "IE"],
  AMS: ["Amsterdam", "NL"],
  FRA: ["Frankfurt", "DE"],
  REK: ["Reykjavík", "IS"],
  LIS: ["Lisbon", "PT"],
  ATH: ["Athens", "GR"],
  TYO: ["Tokyo", "JP"],
  SEL: ["Seoul", "KR"],
};

/** Places counted as "USA" for the domestic filter. */
export const DOMESTIC_COUNTRIES = new Set(["US", "PR", "VI", "GU"]);

export function placeInfo(code, extra = new Map()) {
  const known = PLACES[code] ?? extra.get(code);
  const [name, country] = known ?? [code, null];
  return { name, country, domestic: country ? DOMESTIC_COUNTRIES.has(country) : false };
}
