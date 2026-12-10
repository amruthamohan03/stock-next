import { useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";

/**
 * Colour tokens: a deep teal-navy base with a cyan accent. Every screen styles
 * from these names, so the theme lives in one place.
 */
export const t = {
  surface: "#04121a",
  card: "#0a1e29",
  elevated: "#112b38",
  line: "#1b3b4b",
  fg: "#e7f7fb",
  muted: "#93b3bf",
  faint: "#5e7e8b",
  accent: "#22d3ee",
  /** Filled surfaces under white text (buttons, active tab pill). */
  accentDeep: "#0891b2",
  accentSoft: "rgba(34, 211, 238, 0.14)",
  danger: "#f43f5e",
  success: "#22c55e",
  warning: "#f59e0b",
};

/**
 * Gradient pairs for dashboard cards and headers — the web app's grad-*
 * helpers, plus the cyan hero. Start → end at 135°.
 */
export const GRAD = {
  cyan: ["#06b6d4", "#0e7490"],
  ocean: ["#06b6d4", "#2563eb"],
  blue: ["#3b82f6", "#4f46e5"],
  green: ["#10b981", "#0d9488"],
  violet: ["#8b5cf6", "#c026d3"],
  amber: ["#f59e0b", "#ea580c"],
  rose: ["#f43f5e", "#db2777"],
  teal: ["#14b8a6", "#0f766e"],
  slate: ["#475569", "#1e293b"],
} as const satisfies Record<string, readonly [string, string]>;

export type GradName = keyof typeof GRAD;

export function Screen({ children }: { children: ReactNode }) {
  return <View style={s.screen}>{children}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
}

export function Field({
  label,
  hint,
  ...props
}: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={s.field}>
      <Label>{label}</Label>
      <TextInput
        placeholderTextColor={t.faint}
        {...props}
        style={[s.input, props.multiline && s.inputMultiline, props.style]}
      />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = "primary",
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "soft" | "danger";
  loading?: boolean;
  disabled?: boolean;
}) {
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        s.btn,
        variant === "primary" && s.btnPrimary,
        variant === "soft" && s.btnSoft,
        variant === "danger" && s.btnDanger,
        (pressed || off) && { opacity: off ? 0.55 : 0.8 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === "soft" ? t.fg : "#fff"} size="small" />
      ) : (
        <Text style={[s.btnText, variant === "soft" && { color: t.fg }]}>{title}</Text>
      )}
    </Pressable>
  );
}

/** A tone-coded line of feedback — the phone's stand-in for the web toast. */
export function Banner({ tone, text }: { tone: "error" | "success" | "info"; text: string }) {
  if (!text) return null;
  const color = tone === "error" ? t.danger : tone === "success" ? t.success : t.accent;
  return (
    <View style={[s.banner, { borderColor: color, backgroundColor: `${color}22` }]}>
      <Text style={[s.bannerText, { color }]}>{text}</Text>
    </View>
  );
}

export type Choice = { value: string; label: string };

/**
 * A searchable picker — the web app's `SearchableSelect`, as a full-screen
 * sheet. Every dropdown goes through this: the item list runs to a couple of
 * hundred rows and is unusable as a plain wheel.
 */
export function PickerField({
  label,
  value,
  choices,
  onChange,
  placeholder = "Tap to choose",
  disabled,
}: {
  label: string;
  value: string;
  choices: Choice[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = choices.find((c) => c.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return choices;
    return choices.filter((c) => c.label.toLowerCase().includes(q));
  }, [choices, query]);

  return (
    <View style={s.field}>
      <Label>{label}</Label>
      <Pressable
        onPress={() => !disabled && setOpen(true)}
        style={[s.input, s.pickerTrigger, disabled && { opacity: 0.55 }]}
      >
        <Text style={{ color: selected ? t.fg : t.faint }} numberOfLines={1}>
          {selected?.label ?? placeholder}
        </Text>
        <Text style={{ color: t.faint }}>▾</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[s.screen, { paddingTop: 48 }]}>
          <Text style={s.sheetTitle}>{label}</Text>
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search…"
            placeholderTextColor={t.faint}
            style={s.input}
          />
          <FlatList
            data={filtered}
            keyExtractor={(c) => c.value}
            keyboardShouldPersistTaps="handled"
            style={{ marginTop: 8 }}
            ListEmptyComponent={<Text style={s.empty}>No matches.</Text>}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onChange(item.value);
                  setQuery("");
                  setOpen(false);
                }}
                style={[s.option, item.value === value && { backgroundColor: t.accentSoft }]}
              >
                <Text style={{ color: item.value === value ? t.accent : t.fg }}>
                  {item.label}
                </Text>
              </Pressable>
            )}
          />
          <Button title="Cancel" variant="soft" onPress={() => setOpen(false)} />
        </View>
      </Modal>
    </View>
  );
}

/** A row of mutually exclusive choices — for short lists like the entry type. */
export function SegmentField({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: Choice[];
  onChange: (value: string) => void;
}) {
  return (
    <View style={s.field}>
      <Label>{label}</Label>
      <View style={s.segment}>
        {choices.map((c) => (
          <Pressable
            key={c.value}
            onPress={() => onChange(c.value)}
            style={[s.segmentItem, c.value === value && s.segmentItemOn]}
          >
            <Text style={{ color: c.value === value ? "#fff" : t.muted, fontWeight: "600" }}>
              {c.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** "2026-10-27" → "27 Oct 2026" without pulling in a date library. */
export function formatDate(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/** A small outlined tag, tinted by its colour. */
export function Pill({ text, color }: { text: string; color: string }) {
  return (
    <Text
      style={{
        color,
        borderColor: `${color}55`,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
        fontSize: 11,
        fontWeight: "600",
      }}
    >
      {text}
    </Text>
  );
}

/** Title, a muted subtitle and text actions on the right — the top of every list screen. */
export function ScreenHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions: { label: string; onPress: () => void; badge?: number }[];
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.fg, fontSize: 20, fontWeight: "800" }}>{title}</Text>
        {subtitle ? <Text style={{ color: t.muted, fontSize: 12 }}>{subtitle}</Text> : null}
      </View>
      {actions.map((a) => (
        <Pressable key={a.label} onPress={a.onPress} hitSlop={10} style={{ marginLeft: 16 }}>
          <Text style={{ color: a.badge ? t.warning : t.muted, fontWeight: "600" }}>
            {a.label}
            {a.badge ? ` (${a.badge})` : ""}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The round "+ New entry" button floating over a list. */
export function Fab({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.fab, { opacity: pressed ? 0.85 : 1 }]}
    >
      <Text style={{ color: "#fff", fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

export const s = StyleSheet.create({
  fab: {
    position: "absolute",
    right: 20,
    bottom: 28,
    backgroundColor: t.accentDeep,
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingVertical: 15,
  },
  screen: { flex: 1, backgroundColor: t.surface, padding: 16 },
  card: {
    backgroundColor: t.card,
    borderColor: t.line,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  field: { marginBottom: 12 },
  label: { color: t.fg, fontSize: 13, fontWeight: "600", marginBottom: 6 },
  hint: { color: t.faint, fontSize: 11, marginTop: 4 },
  input: {
    backgroundColor: t.elevated,
    borderColor: t.line,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: t.fg,
    fontSize: 15,
  },
  inputMultiline: { minHeight: 76, textAlignVertical: "top" },
  pickerTrigger: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  btn: { borderRadius: 10, paddingVertical: 13, alignItems: "center", marginTop: 4 },
  btnPrimary: { backgroundColor: t.accentDeep },
  btnSoft: { backgroundColor: t.elevated, borderWidth: 1, borderColor: t.line },
  btnDanger: { backgroundColor: "#be123c" },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  banner: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 12 },
  bannerText: { fontSize: 13, fontWeight: "600" },
  sheetTitle: { color: t.fg, fontSize: 18, fontWeight: "700", marginBottom: 10 },
  option: { paddingVertical: 12, paddingHorizontal: 12, borderRadius: 8 },
  empty: { color: t.faint, textAlign: "center", paddingVertical: 24 },
  segment: { flexDirection: "row", gap: 8 },
  segmentItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: t.elevated,
    borderWidth: 1,
    borderColor: t.line,
  },
  segmentItemOn: { backgroundColor: t.accentDeep, borderColor: t.accentDeep },
});
