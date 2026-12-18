import Constants from "expo-constants";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { loadFlightPrefs, saveFlightPrefs } from "../storage";
import {
  AIRPORT_NAMES, bestTrip, Deal, dealLevel, DealsResponse, dollars, fetchDeals, HOME_AIRPORTS, percentBelow,
  shortDate, stopsLabel, Travelers, travelersLabel, Trip, TripFilters,
} from "./api";
import CalendarModal from "./CalendarModal";
import PriceSlider from "./PriceSlider";

export const TRIP_LENGTHS = {
  weekend: { label: "Long weekend", hint: "2–4 days", minDays: 2, maxDays: 4 },
  week: { label: "About a week", hint: "5–9 days", minDays: 5, maxDays: 9 },
  twoWeeks: { label: "Two weeks", hint: "10–16 days", minDays: 10, maxDays: 16 },
  any: { label: "Any length", hint: "2–21 days", minDays: 2, maxDays: 21 },
} as const;
type LengthKey = keyof typeof TRIP_LENGTHS;
type AirportChoice = "both" | (typeof HOME_AIRPORTS)[number];
type Region = "all" | "us" | "intl";

export const PRICE_MIN = 50;
export const PRICE_MAX = 1500; // the far right of the slider means "any price"

export type FlightPrefs = {
  airports: AirportChoice;
  length: LengthKey;
  region: Region;
  maxPrice: number;
  nonstop: boolean;
  dealsOnly: boolean;
  showTotal: boolean;
} & Travelers;

const DEFAULT_PREFS: FlightPrefs = {
  airports: "both",
  length: "week",
  region: "all",
  maxPrice: 500,
  nonstop: false,
  dealsOnly: false,
  showTotal: false,
  adults: 2,
  children: 1,
};

export default function FlightsScreen() {
  const [prefs, setPrefs] = useState<FlightPrefs | null>(null);
  const [data, setData] = useState<DealsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Deal | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    loadFlightPrefs(DEFAULT_PREFS).then(setPrefs);
  }, []);

  const update = useCallback((patch: Partial<FlightPrefs>) => {
    setPrefs((prev) => {
      const next = { ...(prev ?? DEFAULT_PREFS), ...patch };
      saveFlightPrefs(next);
      return next;
    });
  }, []);

  const filters: TripFilters | null = prefs && {
    minDays: TRIP_LENGTHS[prefs.length].minDays,
    maxDays: TRIP_LENGTHS[prefs.length].maxDays,
    nonstop: prefs.nonstop,
  };
  const filterKey = filters && `${filters.minDays}-${filters.maxDays}-${filters.nonstop}`;

  const load = useCallback(async (f: TripFilters) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchDeals(f, controller.signal));
    } catch (e: any) {
      if (e?.name !== "AbortError") setError(e?.message ?? "Something went wrong");
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  }, []);

  // Trip length and nonstop change what the server returns; everything else filters on the phone.
  useEffect(() => {
    if (filters) load(filters);
  }, [filterKey]);

  const airports = !prefs || prefs.airports === "both" ? HOME_AIRPORTS : [prefs.airports];
  const people = prefs ? prefs.adults + prefs.children : 1;

  const rows = useMemo(() => {
    if (!data || !prefs) return [];
    return data.deals
      .map((deal) => ({ deal, trip: bestTrip(deal, airports) }))
      .filter((r): r is { deal: Deal; trip: Trip } => !!r.trip)
      .filter(({ deal }) => prefs.region === "all" || (prefs.region === "us") === deal.domestic)
      .filter(({ trip }) => prefs.maxPrice >= PRICE_MAX || trip.price <= prefs.maxPrice)
      .filter(({ deal, trip }) => !prefs.dealsOnly || dealLevel(percentBelow(trip.price, deal.typical)) != null)
      .sort((a, b) => a.trip.price - b.trip.price);
  }, [data, prefs, airports.join()]);

  if (!prefs) return <View style={styles.screen} />;

  const priceLabel = prefs.maxPrice >= PRICE_MAX
    ? "Any price"
    : `Under ${dollars(prefs.maxPrice)} per person` + (people > 1 ? `  ·  ${dollars(prefs.maxPrice * people)} for ${people}` : "");

  const header = (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>Flying from</Text>
      <Chips
        value={prefs.airports}
        onChange={(airports) => update({ airports })}
        options={[
          { value: "both", label: "Both" },
          { value: "MSO", label: "Missoula" },
          { value: "BZN", label: "Bozeman" },
        ]}
      />

      <Text style={styles.label}>Trip length</Text>
      <Chips
        value={prefs.length}
        onChange={(length) => update({ length })}
        options={(Object.keys(TRIP_LENGTHS) as LengthKey[]).map((k) => ({ value: k, label: TRIP_LENGTHS[k].label, hint: TRIP_LENGTHS[k].hint }))}
      />

      <Text style={styles.label}>Where</Text>
      <Chips
        value={prefs.region}
        onChange={(region) => update({ region })}
        options={[
          { value: "all", label: "Anywhere" },
          { value: "us", label: "USA" },
          { value: "intl", label: "International" },
        ]}
      />

      <View style={styles.priceHeader}>
        <Text style={styles.label}>Max price</Text>
        <Text style={styles.priceValue}>{priceLabel}</Text>
      </View>
      <PriceSlider value={prefs.maxPrice} min={PRICE_MIN} max={PRICE_MAX} step={25} onChange={(maxPrice) => update({ maxPrice })} />

      <Text style={styles.label}>Travelers</Text>
      <View style={styles.travelers}>
        <Stepper label="Adults" value={prefs.adults} min={1} max={6} onChange={(adults) => update({ adults })} />
        <Stepper label="Kids (2–11)" value={prefs.children} min={0} max={6} onChange={(children) => update({ children })} />
      </View>

      <View style={styles.toggles}>
        <Toggle label="Nonstop only" value={prefs.nonstop} onChange={(nonstop) => update({ nonstop })} />
        <Toggle label="Deals only" value={prefs.dealsOnly} onChange={(dealsOnly) => update({ dealsOnly })} />
        <Toggle label={`Show total for ${people}`} value={prefs.showTotal} onChange={(showTotal) => update({ showTotal })} />
      </View>

      {loading && <ActivityIndicator style={{ marginTop: 16 }} size="large" />}
      {error && <Text style={styles.error}>{error}</Text>}
      {data && !loading && (
        <Text style={styles.summary}>
          {rows.length} {rows.length === 1 ? "destination" : "destinations"} · round trip ·{" "}
          {prefs.showTotal ? `total for ${travelersLabel(prefs)}` : "price per person"}
        </Text>
      )}
    </View>
  );

  return (
    <View style={styles.screen}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>Cheap Flights</Text>
        {data?.mode === "demo" && <Text style={styles.demoTag}>DEMO FARES</Text>}
      </View>
      <FlatList
        data={loading ? [] : rows}
        keyExtractor={(r) => r.deal.code}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 10, paddingBottom: 32 }}
        renderItem={({ item }) => (
          <DealRow
            deal={item.deal}
            trip={item.trip}
            airports={airports}
            people={people}
            showTotal={prefs.showTotal}
            onPress={() => setOpen(item.deal)}
          />
        )}
        ListEmptyComponent={
          data && !loading && !error ? (
            <Text style={styles.empty}>
              No trips match. Try raising the max price{prefs.dealsOnly ? ", turning off “Deals only”" : ""}
              {prefs.nonstop ? ", allowing stops" : ""} or picking another trip length.
            </Text>
          ) : undefined
        }
        ListFooterComponent={
          data && rows.length > 0 ? (
            <Text style={styles.footnote}>
              {data.mode === "demo"
                ? "Demo fares are made up. Add a free Travelpayouts token to the server for real ones."
                : "Fares come from recent searches on Aviasales and can change. Tap a trip and confirm on Google Flights before booking."}
              {" "}A 6-year-old usually pays the adult fare, so totals are price × travelers.
            </Text>
          ) : undefined
        }
        refreshing={false}
        onRefresh={() => filters && load(filters)}
      />
      {filters && (
        <CalendarModal
          deal={open}
          filters={filters}
          airports={airports}
          travelers={prefs}
          onClose={() => setOpen(null)}
        />
      )}
    </View>
  );
}

function DealRow({ deal, trip, airports, people, showTotal, onPress }: {
  deal: Deal; trip: Trip; airports: readonly string[]; people: number; showTotal: boolean; onPress: () => void;
}) {
  const pct = percentBelow(trip.price, deal.typical);
  const level = dealLevel(pct);
  // When browsing both airports, say how much the cheaper one saves.
  const other = airports.length > 1 ? airports.map((a) => deal.byOrigin[a]).find((t) => t && t.origin !== trip.origin) : null;
  const airportSaves = other ? other.price - trip.price : 0;
  const main = showTotal ? trip.price * people : trip.price;
  const secondary = showTotal ? `${dollars(trip.price)} per person` : people > 1 ? `${dollars(trip.price * people)} for ${people}` : "per person";

  return (
    <Pressable style={[styles.row, level === "great" && styles.rowGreat]} onPress={onPress}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.dest}>
          {deal.name}
          {!deal.domestic && deal.country ? <Text style={styles.country}>  {deal.country}</Text> : null}
        </Text>
        <Text style={styles.meta}>
          From {AIRPORT_NAMES[trip.origin] ?? trip.origin} · {stopsLabel(trip.stops)}
        </Text>
        <Text style={styles.meta}>
          {shortDate(trip.departDate)} – {shortDate(trip.returnDate)} · {trip.days} days
        </Text>
        <View style={styles.badges}>
          {level === "great" && <Text style={[styles.badge, styles.badgeGreat]}>🔥 {pct}% below typical</Text>}
          {level === "good" && <Text style={[styles.badge, styles.badgeGood]}>✅ {pct}% below typical</Text>}
          {airportSaves >= 10 && (
            <Text style={[styles.badge, styles.badgeAirport]}>{trip.origin} saves {dollars(airportSaves)}/person</Text>
          )}
        </View>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[styles.price, level && styles.priceDeal]}>{dollars(main)}</Text>
        <Text style={styles.priceSub}>{secondary}</Text>
        {deal.typical != null && <Text style={styles.priceSub}>typical ~{dollars(deal.typical)}</Text>}
        <Text style={styles.more}>Dates ›</Text>
      </View>
    </Pressable>
  );
}

export function Chips<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={o.value} style={[styles.chip, active && styles.chipActive]} onPress={() => onChange(o.value)}>
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{o.label}</Text>
            {o.hint && <Text style={[styles.chipHint, active && styles.chipTextActive]}>{o.hint}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepLabel}>{label}</Text>
      <Pressable style={styles.stepBtn} onPress={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>
        <Text style={[styles.stepText, value <= min && styles.disabled]}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable style={styles.stepBtn} onPress={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>
        <Text style={[styles.stepText, value >= max && styles.disabled]}>+</Text>
      </Pressable>
    </View>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Switch value={value} onValueChange={onChange} />
      <Text style={styles.meta}>{label}</Text>
    </View>
  );
}

export const GREEN = "#0a7d38";
export const BLUE = "#1a5fd0";

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f4f5f7", paddingTop: Constants.statusBarHeight + 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, marginBottom: 4 },
  title: { fontSize: 28, fontWeight: "800", color: "#1b1f24" },
  demoTag: { fontSize: 11, fontWeight: "700", color: "#9a5b00", backgroundColor: "#fff1d6", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  label: { fontSize: 13, fontWeight: "600", color: "#5b616b", marginTop: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: "#fff", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: "#dde0e5", alignItems: "center" },
  chipActive: { backgroundColor: BLUE, borderColor: BLUE },
  chipText: { color: "#1b1f24", fontSize: 14 },
  chipHint: { color: "#5b616b", fontSize: 11 },
  chipTextActive: { color: "#fff", fontWeight: "600" },
  priceHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  priceValue: { fontSize: 15, fontWeight: "700", color: "#1b1f24" },
  travelers: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", backgroundColor: "#fff", borderRadius: 12, padding: 10, borderWidth: 1, borderColor: "#dde0e5" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 6 },
  stepLabel: { fontSize: 15, color: "#1b1f24", marginRight: 4 },
  stepBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: "#eef0f3", alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 18, fontWeight: "700", color: BLUE },
  stepValue: { fontSize: 16, fontWeight: "700", minWidth: 16, textAlign: "center", color: "#1b1f24" },
  disabled: { color: "#b8bcc3" },
  toggles: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 10 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 6 },
  error: { color: "#b3261e", fontSize: 15, marginTop: 12 },
  summary: { fontSize: 13, color: "#5b616b", marginTop: 14, marginBottom: 2 },
  empty: { color: "#5b616b", textAlign: "center", marginTop: 24, lineHeight: 20 },
  footnote: { color: "#5b616b", fontSize: 12, marginTop: 8, lineHeight: 17 },
  row: { flexDirection: "row", gap: 12, backgroundColor: "#fff", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "transparent" },
  rowGreat: { borderColor: GREEN },
  dest: { fontSize: 18, fontWeight: "800", color: "#1b1f24" },
  country: { fontSize: 12, fontWeight: "600", color: "#5b616b" },
  meta: { fontSize: 13, color: "#5b616b" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  badge: { fontSize: 11, fontWeight: "700", paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: "hidden" },
  badgeGreat: { backgroundColor: "#d7f2e1", color: GREEN },
  badgeGood: { backgroundColor: "#e7f5ec", color: GREEN },
  badgeAirport: { backgroundColor: "#e6eefc", color: BLUE },
  price: { fontSize: 22, fontWeight: "800", color: "#1b1f24" },
  priceDeal: { color: GREEN },
  priceSub: { fontSize: 12, color: "#5b616b", marginTop: 1 },
  more: { fontSize: 13, fontWeight: "700", color: BLUE, marginTop: 8 },
});
