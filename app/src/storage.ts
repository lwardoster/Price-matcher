import AsyncStorage from "@react-native-async-storage/async-storage";

const RECENTS_KEY = "recentSearches";
const STORE_KEY = "currentStore";

export async function loadRecents(): Promise<string[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(RECENTS_KEY)) ?? "[]");
  } catch {
    return [];
  }
}

export async function addRecent(query: string, existing: string[]): Promise<string[]> {
  const next = [query, ...existing.filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(0, 10);
  await AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(next)).catch(() => {});
  return next;
}

export async function clearRecents() {
  await AsyncStorage.removeItem(RECENTS_KEY).catch(() => {});
}

export async function loadCurrentStore(): Promise<string | null> {
  return AsyncStorage.getItem(STORE_KEY).catch(() => null);
}

export async function saveCurrentStore(store: string | null) {
  if (store) await AsyncStorage.setItem(STORE_KEY, store).catch(() => {});
  else await AsyncStorage.removeItem(STORE_KEY).catch(() => {});
}

// ---------- app shell & flights ----------

export type Tab = "shop" | "flights";
const TAB_KEY = "currentTab";

export async function loadTab(): Promise<Tab> {
  const t = await AsyncStorage.getItem(TAB_KEY).catch(() => null);
  return t === "shop" || t === "flights" ? t : "flights";
}

export function saveTab(tab: Tab) {
  AsyncStorage.setItem(TAB_KEY, tab).catch(() => {});
}

const FLIGHT_PREFS_KEY = "flightPrefs";

/** Load saved flight filters, filling in anything missing from `defaults`. */
export async function loadFlightPrefs<T extends object>(defaults: T): Promise<T> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(FLIGHT_PREFS_KEY)) ?? "{}");
    return { ...defaults, ...(saved && typeof saved === "object" ? saved : {}) };
  } catch {
    return defaults;
  }
}

export function saveFlightPrefs(prefs: object) {
  AsyncStorage.setItem(FLIGHT_PREFS_KEY, JSON.stringify(prefs)).catch(() => {});
}
