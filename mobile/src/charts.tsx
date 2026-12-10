import { Text, View } from "react-native";
import { t } from "./ui";

/**
 * Small charts drawn with plain views — no chart library, so no native module
 * to build and nothing to break on a new React Native.
 */

const fmt = (n: number) => n.toLocaleString("en-IN");

/** A legend swatch and its label. */
export function Legend({ items }: { items: { label: string; color: string; value?: number | string }[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
      {items.map((i) => (
        <View key={i.label} style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: i.color, marginRight: 6 }} />
          <Text style={{ color: t.muted, fontSize: 12 }}>
            {i.label}
            {i.value !== undefined ? <Text style={{ color: t.fg, fontWeight: "700" }}>{`  ${i.value}`}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Paired vertical bars per period — e.g. received against issued per month.
 * Bars scale to the largest value; each bar's number sits on top of it.
 */
export function PairedBars({
  data,
  a,
  b,
  height = 140,
}: {
  data: { label: string; a: number; b: number }[];
  a: { label: string; color: string };
  b: { label: string; color: string };
  height?: number;
}) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  const bar = (value: number, color: string) => (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height }}>
      {value ? <Text style={{ color: t.faint, fontSize: 8, marginBottom: 2 }}>{value}</Text> : null}
      <View
        style={{
          width: "80%",
          maxWidth: 14,
          height: Math.max(value ? 3 : 0, (value / max) * (height - 14)),
          backgroundColor: color,
          borderTopLeftRadius: 4,
          borderTopRightRadius: 4,
        }}
      />
    </View>
  );

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", borderBottomWidth: 1, borderBottomColor: t.line }}>
        {data.map((d) => (
          <View key={d.label} style={{ flex: 1, flexDirection: "row", paddingHorizontal: 1 }}>
            {bar(d.a, a.color)}
            {bar(d.b, b.color)}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", marginTop: 4 }}>
        {data.map((d) => (
          <Text key={d.label} style={{ flex: 1, color: t.faint, fontSize: 9, textAlign: "center" }} numberOfLines={1}>
            {d.label}
          </Text>
        ))}
      </View>
      <Legend items={[a, b]} />
    </View>
  );
}

/** Horizontal bars, one per row, scaled to the largest — a ranked list. */
export function BarList({
  rows,
  color = t.accent,
  suffix = "",
}: {
  rows: { label: string; value: number; color?: string; note?: string }[];
  color?: string;
  suffix?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View>
      {rows.map((r) => (
        <View key={r.label} style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: "row", marginBottom: 4 }}>
            <Text style={{ color: t.fg, fontSize: 13, flex: 1, fontWeight: "600" }} numberOfLines={1}>
              {r.label}
            </Text>
            {r.note ? <Text style={{ color: t.faint, fontSize: 11, marginRight: 8 }}>{r.note}</Text> : null}
            <Text style={{ color: t.fg, fontSize: 13, fontWeight: "800" }}>
              {fmt(r.value)}
              {suffix}
            </Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: t.elevated, overflow: "hidden" }}>
            <View
              style={{
                width: `${(r.value / max) * 100}%`,
                height: "100%",
                borderRadius: 4,
                backgroundColor: r.color ?? color,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

/** One bar split into coloured shares of a whole, with a legend of counts. */
export function ShareBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  return (
    <View>
      <View style={{ flexDirection: "row", height: 14, borderRadius: 7, overflow: "hidden", backgroundColor: t.elevated }}>
        {shown.map((p) => (
          <View key={p.label} style={{ flex: p.value, backgroundColor: p.color }} />
        ))}
      </View>
      <Legend
        items={parts.map((p) => ({
          label: p.label,
          color: p.color,
          value: total ? `${fmt(p.value)} · ${Math.round((p.value / total) * 100)}%` : 0,
        }))}
      />
    </View>
  );
}

/** A thin progress line under a figure — e.g. how much of the stock is still on hand. */
export function Meter({ value, max, color = t.accent }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: t.elevated, overflow: "hidden", marginTop: 8 }}>
      <View style={{ width: `${pct}%`, height: "100%", backgroundColor: color, borderRadius: 3 }} />
    </View>
  );
}
