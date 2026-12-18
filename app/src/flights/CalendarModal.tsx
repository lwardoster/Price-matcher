import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  AIRPORT_NAMES, CalendarResponse, Deal, dealLevel, dollars, fetchCalendar, googleFlightsUrl, monthTitle,
  percentBelow, shortDate, stopsLabel, Travelers, Trip, TripFilters,
} from "./api";

type Props = {
  deal: Deal | null; // null = closed
  filters: TripFilters;
  airports: readonly string[];
  travelers: Travelers;
  onClose: () => void;
};

export default function CalendarModal({ deal, filters, airports, travelers, onClose }: Props) {
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string>(airports[0]);
  const [selected, setSelected] = useState<Trip | null>(null);
  const people = travelers.adults + travelers.children;

  useEffect(() => {
    if (!deal) return;
    const controller = new AbortController();
    setData(null);
    setError(null);
    setSelected(null);
    fetchCalendar(deal.code, filters, controller.signal)
      .then((res) => {
        setData(res);
        // Start on whichever airport is cheapest, with its cheapest day picked.
        const cheapest = airports
          .map((a) => cheapestOf(res.byOrigin[a] ?? []))
          .filter((t): t is Trip => !!t)
          .sort((a, b) => a.price - b.price)[0];
        setOrigin(cheapest?.origin ?? airports[0]);
        setSelected(cheapest ?? null);
      })
      .catch((e) => e?.name !== "AbortError" && setError(e?.message ?? "Something went wrong"));
    return () => controller.abort();
  }, [deal?.code, filters.minDays, filters.maxDays, filters.nonstop, airports.join()]);

  const trips = data?.byOrigin[origin] ?? [];
  const byDate = useMemo(() => new Map(trips.map((t) => [t.departDate, t])), [trips]);
  const [low, high] = useMemo(() => tertiles(trips.map((t) => t.price)), [trips]);

  function pickOrigin(a: string) {
    setOrigin(a);
    const list = data?.byOrigin[a] ?? [];
    // keep the same date if that airport has it, otherwise jump to its cheapest
    setSelected((cur) => (cur && list.find((t) => t.departDate === cur.departDate)) || cheapestOf(list));
  }

  const otherSameDay = selected
    ? airports.filter((a) => a !== selected.origin).map((a) => data?.byOrigin[a]?.find((t) => t.departDate === selected.departDate)).find(Boolean)
    : null;
  const pct = selected ? percentBelow(selected.price, data?.typical ?? null) : null;

  return (
    <Modal visible={!!deal} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{deal?.name}</Text>
            <Text style={styles.sub}>
              Round trip · {filters.minDays}–{filters.maxDays} days{filters.nonstop ? " · nonstop" : ""}
              {data?.typical ? ` · typical ~${dollars(data.typical)}` : ""}
            </Text>
          </View>
          <Pressable onPress={onClose} style={styles.close} accessibilityLabel="Close">
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        {airports.length > 1 && data && (
          <View style={styles.origins}>
            {airports.map((a) => {
              const best = cheapestOf(data.byOrigin[a] ?? []);
              const active = a === origin;
              return (
                <Pressable key={a} style={[styles.origin, active && styles.originActive]} onPress={() => pickOrigin(a)}>
                  <Text style={[styles.originName, active && styles.white]}>From {AIRPORT_NAMES[a] ?? a}</Text>
                  <Text style={[styles.originPrice, active && styles.white]}>{best ? `from ${dollars(best.price)}` : "no fares"}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {!data && !error && <ActivityIndicator style={{ marginTop: 32 }} size="large" />}
        {error && <Text style={styles.error}>{error}</Text>}

        {data && (
          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 18 }}>
            <View style={styles.legend}>
              <Legend color={CHEAP} label={`under ${dollars(low)}`} />
              <Legend color={MID} label="middle" />
              <Legend color={PRICEY} label={`over ${dollars(high)}`} />
            </View>
            {data.months.map((m) => (
              <MonthGrid
                key={m}
                month={m}
                byDate={byDate}
                low={low}
                high={high}
                selected={selected?.departDate}
                onPick={setSelected}
              />
            ))}
            {trips.length === 0 && <Text style={styles.empty}>No fares found from {AIRPORT_NAMES[origin] ?? origin} for this trip length.</Text>}
            <Text style={styles.note}>
              Each day shows the cheapest round trip leaving that day. Prices are per person.
              {data.mode === "demo" ? " These are made-up demo fares." : " Fares come from recent searches, so some days may be missing."}
            </Text>
          </ScrollView>
        )}

        {selected && deal && (
          <View style={styles.tripCard}>
            <Text style={styles.tripDates}>
              {shortDate(selected.departDate)} → {shortDate(selected.returnDate)} · {selected.days} days
            </Text>
            <Text style={styles.sub}>
              From {AIRPORT_NAMES[selected.origin] ?? selected.origin} · {stopsLabel(selected.stops)}
              {selected.airline ? ` · ${selected.airline}` : ""}
              {pct != null && pct >= 5 ? ` · ${pct}% below typical` : ""}
            </Text>
            <View style={styles.tripPrices}>
              <Text style={[styles.tripPrice, dealLevel(pct) && { color: GREEN }]}>{dollars(selected.price)}</Text>
              <Text style={styles.sub}> per person</Text>
              {people > 1 && <Text style={styles.tripTotal}>  ·  {dollars(selected.price * people)} for {people}</Text>}
            </View>
            {otherSameDay && (
              <Text style={styles.sub}>
                From {AIRPORT_NAMES[otherSameDay.origin] ?? otherSameDay.origin} that day: {dollars(otherSameDay.price)}
                {otherSameDay.price < selected.price ? ` (saves ${dollars(selected.price - otherSameDay.price)})` : ""}
              </Text>
            )}
            <Pressable
              style={styles.cta}
              onPress={() => WebBrowser.openBrowserAsync(googleFlightsUrl(selected, deal.name, travelers, filters.nonstop))}
            >
              <Text style={styles.ctaText}>Check on Google Flights</Text>
            </Pressable>
            {selected.link && (
              <Pressable onPress={() => WebBrowser.openBrowserAsync(selected.link!)}>
                <Text style={styles.link}>See this fare on Aviasales</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </Modal>
  );
}

function MonthGrid({ month, byDate, low, high, selected, onPick }: {
  month: string; byDate: Map<string, Trip>; low: number; high: number; selected?: string; onPick: (t: Trip) => void;
}) {
  const [y, m] = month.split("-").map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(firstDow).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  // Drop whole weeks that are already over.
  const today = localToday();
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const isPast = (day: number | null) => !day || `${month}-${String(day).padStart(2, "0")}` < today;
  const visible = weeks.filter((w) => !w.every(isPast)).flat();
  if (!visible.length) return null;

  return (
    <View>
      <Text style={styles.monthTitle}>{monthTitle(month)}</Text>
      <View style={styles.grid}>
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <Text key={i} style={[styles.cell, styles.dow]}>{d}</Text>
        ))}
        {visible.map((day, i) => {
          if (!day) return <View key={i} style={styles.cell} />;
          const iso = `${month}-${String(day).padStart(2, "0")}`;
          const trip = byDate.get(iso);
          const bg = !trip ? "transparent" : trip.price <= low ? CHEAP : trip.price >= high ? PRICEY : MID;
          return (
            <Pressable
              key={i}
              style={[styles.cell, styles.day, { backgroundColor: bg }, iso === selected && styles.daySelected]}
              onPress={() => trip && onPick(trip)}
              disabled={!trip}
            >
              <Text style={[styles.dayNum, !trip && styles.dayEmpty]}>{day}</Text>
              {trip && <Text style={styles.dayPrice}>{shortPrice(trip.price)}</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color }} />
      <Text style={styles.sub}>{label}</Text>
    </View>
  );
}

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function cheapestOf(trips: Trip[]): Trip | null {
  return trips.reduce<Trip | null>((a, b) => (!a || b.price < a.price ? b : a), null);
}

/** Price cut-offs for the cheapest third and the most expensive third. */
function tertiles(prices: number[]): [number, number] {
  if (!prices.length) return [0, 0];
  const s = [...prices].sort((a, b) => a - b);
  return [s[Math.floor((s.length - 1) / 3)], s[Math.ceil(((s.length - 1) * 2) / 3)]];
}

const shortPrice = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);

const GREEN = "#0a7d38";
const BLUE = "#1a5fd0";
const CHEAP = "#c9efd6";
const MID = "#fdf0c4";
const PRICEY = "#fbd5d0";

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f4f5f7", paddingTop: Constants.statusBarHeight + 8 },
  header: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 16, gap: 12 },
  title: { fontSize: 26, fontWeight: "800", color: "#1b1f24" },
  sub: { fontSize: 13, color: "#5b616b" },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#e4e7eb", alignItems: "center", justifyContent: "center" },
  closeText: { fontSize: 16, fontWeight: "700", color: "#30363d" },
  origins: { flexDirection: "row", gap: 8, paddingHorizontal: 16, marginTop: 12 },
  origin: { flex: 1, backgroundColor: "#fff", borderRadius: 12, padding: 10, borderWidth: 1, borderColor: "#dde0e5" },
  originActive: { backgroundColor: BLUE, borderColor: BLUE },
  originName: { fontSize: 14, fontWeight: "700", color: "#1b1f24" },
  originPrice: { fontSize: 13, color: "#5b616b" },
  white: { color: "#fff" },
  error: { color: "#b3261e", padding: 16, fontSize: 15 },
  empty: { color: "#5b616b", textAlign: "center" },
  note: { fontSize: 12, color: "#5b616b", lineHeight: 17 },
  legend: { flexDirection: "row", gap: 14, marginTop: 8 },
  monthTitle: { fontSize: 17, fontWeight: "800", color: "#1b1f24", marginBottom: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 2 },
  dow: { aspectRatio: undefined, textAlign: "center", fontSize: 12, fontWeight: "700", color: "#8a8f98", paddingBottom: 4 },
  day: { borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#f4f5f7" },
  daySelected: { borderColor: BLUE },
  dayNum: { fontSize: 12, color: "#30363d", fontWeight: "600" },
  dayEmpty: { color: "#b8bcc3", fontWeight: "400" },
  dayPrice: { fontSize: 11, fontWeight: "800", color: "#1b1f24" },
  tripCard: { backgroundColor: "#fff", borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, paddingBottom: 28, gap: 4, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 10, elevation: 8 },
  tripDates: { fontSize: 17, fontWeight: "800", color: "#1b1f24" },
  tripPrices: { flexDirection: "row", alignItems: "baseline", marginTop: 4 },
  tripPrice: { fontSize: 28, fontWeight: "900", color: "#1b1f24" },
  tripTotal: { fontSize: 15, fontWeight: "700", color: "#30363d" },
  cta: { backgroundColor: BLUE, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 10 },
  ctaText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  link: { color: BLUE, fontWeight: "600", textAlign: "center", marginTop: 8 },
});
