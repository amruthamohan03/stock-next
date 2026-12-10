import { Children, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { GRAD, t, type GradName } from "./ui";

/**
 * The richer building blocks every module screen is made of: gradient tiles,
 * page headers, avatars, chips, empty/loading/error states and file rows.
 * Kept apart from `ui.tsx` (form controls) so neither file sprawls.
 */

export type IconName = ComponentProps<typeof Ionicons>["name"];

/* ------------------------------------------------------------ layout */

/**
 * Space to keep clear of the system bars. Android draws the app edge to edge,
 * under the status bar and the gesture/navigation bar: the status bar height
 * is reported exactly; the bottom bar is not measurable without a native
 * module, so it gets a fixed allowance that covers gesture navigation.
 * (react-native-safe-area-context is not used: its generated C++ paths exceed
 * Windows' 260-character limit when this project is built in place.)
 */
export function useInsets() {
  useWindowDimensions(); // re-render on rotation
  if (Platform.OS !== "android") return { top: 0, bottom: 0 };
  return { top: StatusBar.currentHeight ?? 24, bottom: 24 };
}

/** Content never grows wider than this; on tablets it sits centred. */
export const MAX_WIDTH = 1000;

/**
 * Column count for a grid by screen width: `phone` below 600dp, `wide` from
 * 900dp, in between for small tablets and phones in landscape.
 */
export function useColumns(phone: number, wide: number) {
  const { width } = useWindowDimensions();
  const w = Math.min(width, MAX_WIDTH);
  if (w >= 900) return wide;
  if (w >= 600) return Math.round((phone + wide) / 2);
  return phone;
}

/** Lays children out in `cols` equal columns with a consistent gap. */
export function Grid({ cols, gap = 12, children }: { cols: number; gap?: number; children: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -gap / 2 }}>
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={{ width: `${100 / cols}%`, paddingHorizontal: gap / 2, marginBottom: gap }}>
          {child}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------- gradients */

export function Gradient({
  name,
  style,
  children,
}: {
  name: GradName;
  style?: object;
  children?: ReactNode;
}) {
  return (
    <LinearGradient colors={GRAD[name]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={style}>
      {children}
    </LinearGradient>
  );
}

/** Soft white circles in a gradient's corner, for depth. Purely decorative. */
function Rings() {
  return (
    <>
      <View pointerEvents="none" style={[k.ring, { width: 120, height: 120, top: -40, right: -30 }]} />
      <View pointerEvents="none" style={[k.ring, { width: 80, height: 80, bottom: -34, right: 40, opacity: 0.6 }]} />
    </>
  );
}

/** A dashboard tile: gradient, icon, big number, label. */
export function StatCard({
  grad,
  icon,
  value,
  label,
  onPress,
}: {
  grad: GradName;
  icon: IconName;
  value: number | string;
  label: string;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [pressed && { transform: [{ scale: 0.97 }] }]}>
      <Gradient name={grad} style={k.stat}>
        <Rings />
        <View style={k.statIcon}>
          <Ionicons name={icon} size={20} color="#fff" />
        </View>
        <Text style={k.statValue}>{value}</Text>
        <Text style={k.statLabel} numberOfLines={1}>
          {label}
        </Text>
      </Gradient>
    </Pressable>
  );
}

/** The coloured banner at the top of a list or detail screen. */
export function Hero({
  grad = "cyan",
  eyebrow,
  title,
  subtitle,
  onBack,
  right,
  children,
}: {
  grad?: GradName;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Gradient name={grad} style={k.hero}>
      <Rings />
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={12} style={k.heroBack}>
            <Ionicons name="chevron-back" size={20} color="#fff" />
          </Pressable>
        ) : null}
        {eyebrow ? <Text style={k.eyebrow}>{eyebrow}</Text> : null}
        <View style={{ flex: 1 }} />
        {right}
      </View>
      <Text style={k.heroTitle}>{title}</Text>
      {subtitle ? <Text style={k.heroSub}>{subtitle}</Text> : null}
      {children}
    </Gradient>
  );
}

/** A translucent stat inside a Hero: icon, value, caption. */
export function HeroStat({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <View style={k.heroStat}>
      <Ionicons name={icon} size={15} color="rgba(255,255,255,0.85)" />
      <View style={{ marginLeft: 8, flexShrink: 1 }}>
        <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }} numberOfLines={1}>
          {value}
        </Text>
        <Text style={{ color: "rgba(255,255,255,0.75)", fontSize: 10 }}>{label}</Text>
      </View>
    </View>
  );
}

/* --------------------------------------------------------------- bits */

/** A rounded square with a gradient and an icon — the leading mark on a list row. */
export function IconTile({ grad, icon, size = 44 }: { grad: GradName; icon: IconName; size?: number }) {
  return (
    <Gradient name={grad} style={[k.tile, { width: size, height: size, borderRadius: size * 0.3 }]}>
      <Ionicons name={icon} size={size * 0.48} color="#fff" />
    </Gradient>
  );
}

const AVATAR_GRADS: GradName[] = ["cyan", "violet", "green", "amber", "rose", "blue", "teal"];

/** "Amrutha Mohan" → "AM" */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/** Initials on a gradient picked from the name, so a person keeps one colour. */
export function Avatar({ name, size = 40, online }: { name: string; size?: number; online?: boolean }) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const grad = AVATAR_GRADS[Math.abs(hash) % AVATAR_GRADS.length];
  return (
    <View>
      <Gradient name={grad} style={[k.tile, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.36 }}>{initials(name)}</Text>
      </Gradient>
      {online !== undefined ? (
        <View style={[k.dot, { backgroundColor: online ? t.success : t.faint }]} />
      ) : null}
    </View>
  );
}

/** A small rounded tag. `color` tints text, border and background. */
export function Chip({ text, color = t.accent, icon }: { text: string; color?: string; icon?: IconName }) {
  return (
    <View style={[k.chip, { borderColor: `${color}55`, backgroundColor: `${color}1f` }]}>
      {icon ? <Ionicons name={icon} size={11} color={color} style={{ marginRight: 4 }} /> : null}
      <Text style={{ color, fontSize: 11, fontWeight: "700" }}>{text}</Text>
    </View>
  );
}

/** Tappable filter pill for a horizontal row of choices. */
export function FilterPill({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[k.pill, on && { backgroundColor: t.accentDeep, borderColor: t.accentDeep }]}>
      <Text style={{ color: on ? "#fff" : t.muted, fontWeight: "600", fontSize: 12 }}>{text}</Text>
    </Pressable>
  );
}

export function SearchBar({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View style={k.search}>
      <Ionicons name="search" size={18} color={t.faint} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.faint}
        autoCorrect={false}
        style={{ flex: 1, color: t.fg, fontSize: 15, marginLeft: 8, paddingVertical: 10 }}
      />
      {value ? (
        <Pressable onPress={() => onChange("")} hitSlop={10}>
          <Ionicons name="close-circle" size={18} color={t.faint} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 22, marginBottom: 10 }}>
      <View style={k.sectionBar} />
      <Text style={{ color: t.fg, fontSize: 16, fontWeight: "800", flex: 1 }}>{children}</Text>
      {action}
    </View>
  );
}

/** Label/value line with a leading icon, for detail screens. */
export function InfoRow({ icon, label, value }: { icon: IconName; label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={k.infoRow}>
      <View style={k.infoIcon}>
        <Ionicons name={icon} size={16} color={t.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.faint, fontSize: 11, fontWeight: "600" }}>{label}</Text>
        <Text style={{ color: t.fg, fontSize: 14, marginTop: 1 }}>{value}</Text>
      </View>
    </View>
  );
}

/** A titled card that holds a chart or a short list. */
export function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={[k.listCard, { padding: 16, marginBottom: 12 }]}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.fg, fontWeight: "800", fontSize: 15 }}>{title}</Text>
          {subtitle ? <Text style={{ color: t.faint, fontSize: 12, marginTop: 2 }}>{subtitle}</Text> : null}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

/** A row of small labelled figures, e.g. opening / received / issued / balance. */
export function Figures({ items }: { items: { label: string; value: number | string; color?: string }[] }) {
  return (
    <View style={{ flexDirection: "row", backgroundColor: t.elevated, borderRadius: 12, paddingVertical: 8 }}>
      {items.map((f, i) => (
        <View
          key={f.label}
          style={{ flex: 1, alignItems: "center", borderLeftWidth: i ? 1 : 0, borderLeftColor: t.line, paddingHorizontal: 2 }}
        >
          <Text style={{ color: f.color ?? t.fg, fontWeight: "800", fontSize: 15 }}>
            {typeof f.value === "number" ? f.value.toLocaleString("en-IN") : f.value}
          </Text>
          <Text style={{ color: t.faint, fontSize: 10, marginTop: 1 }} numberOfLines={1}>
            {f.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A horizontal strip of filter pills. */
export function PillRow<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
      {options.map((o) => (
        <FilterPill key={o.key} text={o.label} on={o.key === value} onPress={() => onChange(o.key)} />
      ))}
    </ScrollView>
  );
}

/* --------------------------------------------------------------- states */

export function Loading() {
  return <ActivityIndicator color={t.accent} size="large" style={{ marginTop: 48 }} />;
}

export function EmptyState({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 48, paddingHorizontal: 24 }}>
      <View style={k.emptyIcon}>
        <Ionicons name={icon} size={30} color={t.accent} />
      </View>
      <Text style={{ color: t.fg, fontWeight: "700", fontSize: 16, marginTop: 14 }}>{title}</Text>
      {text ? <Text style={{ color: t.muted, textAlign: "center", marginTop: 6 }}>{text}</Text> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 48, paddingHorizontal: 24 }}>
      <View style={[k.emptyIcon, { backgroundColor: `${t.danger}22` }]}>
        <Ionicons name="cloud-offline-outline" size={30} color={t.danger} />
      </View>
      <Text style={{ color: t.fg, fontWeight: "700", fontSize: 16, marginTop: 14 }}>Couldn&apos;t load this</Text>
      <Text style={{ color: t.muted, textAlign: "center", marginTop: 6 }}>{message}</Text>
      <Pressable onPress={onRetry} style={[k.pill, { marginTop: 16, backgroundColor: t.accentDeep, borderColor: t.accentDeep }]}>
        <Text style={{ color: "#fff", fontWeight: "700" }}>Try again</Text>
      </Pressable>
    </View>
  );
}

/** A tappable card row: leading mark, title, subtitle, trailing content, chevron. */
export function ListCard({
  lead,
  title,
  subtitle,
  trailing,
  footer,
  onPress,
}: {
  lead?: ReactNode;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  footer?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [k.listCard, pressed && { backgroundColor: t.elevated }]}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {lead ? <View style={{ marginRight: 12 }}>{lead}</View> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.fg, fontWeight: "700", fontSize: 15 }} numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {trailing}
        {onPress ? <Ionicons name="chevron-forward" size={18} color={t.faint} style={{ marginLeft: 6 }} /> : null}
      </View>
      {footer ? <View style={{ marginTop: 10 }}>{footer}</View> : null}
    </Pressable>
  );
}

export const k = StyleSheet.create({
  ring: { position: "absolute", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.12)" },
  stat: { borderRadius: 18, padding: 14, minHeight: 116, overflow: "hidden" },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: { color: "#fff", fontSize: 26, fontWeight: "800", marginTop: 10 },
  statLabel: { color: "rgba(255,255,255,0.88)", fontSize: 12, fontWeight: "600" },
  hero: { borderRadius: 22, padding: 18, overflow: "hidden", marginBottom: 14 },
  heroBack: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  eyebrow: { color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "700", letterSpacing: 1.4, textTransform: "uppercase" },
  heroTitle: { color: "#fff", fontSize: 22, fontWeight: "800" },
  heroSub: { color: "rgba(255,255,255,0.85)", fontSize: 13, marginTop: 4 },
  heroStat: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexBasis: "48%",
    flexGrow: 1,
  },
  tile: { alignItems: "center", justifyContent: "center" },
  dot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: t.card,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  pill: {
    borderWidth: 1,
    borderColor: t.line,
    backgroundColor: t.card,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: t.card,
    borderColor: t.line,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
  },
  sectionBar: { width: 4, height: 18, borderRadius: 2, backgroundColor: t.accent, marginRight: 8 },
  infoRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  infoIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: t.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: t.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  listCard: {
    backgroundColor: t.card,
    borderColor: t.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
});
