import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import FlightsScreen from "./src/flights/FlightsScreen";
import ShopScreen from "./src/ShopScreen";
import { loadTab, saveTab, Tab } from "./src/storage";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "shop", label: "Shop", icon: "🛒" },
  { key: "flights", label: "Flights", icon: "✈️" },
];

export default function App() {
  const [tab, setTab] = useState<Tab | null>(null);
  // Screens stay mounted once opened, so switching tabs keeps your results.
  const [opened, setOpened] = useState<Set<Tab>>(new Set());

  useEffect(() => {
    loadTab().then(select);
  }, []);

  function select(next: Tab) {
    setTab(next);
    setOpened((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
    saveTab(next);
  }

  return (
    <View style={styles.app}>
      <StatusBar style="dark" />
      <View style={styles.body}>
        {opened.has("shop") && (
          <View style={[styles.page, tab !== "shop" && styles.hidden]}>
            <ShopScreen />
          </View>
        )}
        {opened.has("flights") && (
          <View style={[styles.page, tab !== "flights" && styles.hidden]}>
            <FlightsScreen />
          </View>
        )}
      </View>
      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = t.key === tab;
          return (
            <Pressable key={t.key} style={styles.tab} onPress={() => select(t.key)} accessibilityRole="tab" accessibilityState={{ selected: active }}>
              <Text style={[styles.tabIcon, !active && styles.dim]}>{t.icon}</Text>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: "#f4f5f7" },
  body: { flex: 1 },
  page: { flex: 1 },
  hidden: { display: "none" },
  tabBar: { flexDirection: "row", borderTopWidth: 1, borderTopColor: "#dde0e5", backgroundColor: "#fff", paddingBottom: 18, paddingTop: 6 },
  tab: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 4 },
  tabIcon: { fontSize: 20 },
  dim: { opacity: 0.45 },
  tabLabel: { fontSize: 12, fontWeight: "600", color: "#5b616b" },
  tabLabelActive: { color: "#1a5fd0" },
});
