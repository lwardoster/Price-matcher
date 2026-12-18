import { useRef, useState } from "react";
import { GestureResponderEvent, StyleSheet, View } from "react-native";

type Props = {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
};

/** A simple drag-or-tap slider (no extra packages, works in Expo Go and on the web). */
export default function PriceSlider({ value, min, max, step, onChange }: Props) {
  const [width, setWidth] = useState(0);
  const last = useRef(value);
  const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)));

  function update(e: GestureResponderEvent) {
    if (!width) return;
    const r = Math.min(1, Math.max(0, e.nativeEvent.locationX / width));
    const next = Math.min(max, Math.max(min, Math.round((min + r * (max - min)) / step) * step));
    if (next !== last.current) {
      last.current = next;
      onChange(next);
    }
  }

  return (
    <View
      style={styles.hitArea}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={update}
      onResponderMove={update}
      onResponderTerminationRequest={() => false}
      accessibilityRole="adjustable"
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        const next = e.nativeEvent.actionName === "increment" ? value + step : value - step;
        onChange(Math.min(max, Math.max(min, next)));
      }}
    >
      <View pointerEvents="none" style={styles.track}>
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
      </View>
      <View pointerEvents="none" style={[styles.thumb, { left: ratio * width - THUMB / 2 }]} />
    </View>
  );
}

const THUMB = 26;
const BLUE = "#1a5fd0";

const styles = StyleSheet.create({
  hitArea: { height: 40, justifyContent: "center", marginHorizontal: THUMB / 2 },
  track: { height: 6, borderRadius: 3, backgroundColor: "#dde0e5", overflow: "hidden" },
  fill: { height: 6, backgroundColor: BLUE },
  thumb: {
    position: "absolute",
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: BLUE,
    top: (40 - THUMB) / 2,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
