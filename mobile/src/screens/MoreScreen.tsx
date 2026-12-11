import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getRelay, getServerUrl, type Mode, type SessionUser } from "../api";
import { Avatar, Gradient, IconTile, SectionTitle, type IconName } from "../kit";
import type { Access } from "../modules";
import type { Nav } from "../nav";
import { t, type GradName } from "../ui";

/** Profile, the sections that don't fit in the tab bar, connection info and sign out. */
export default function MoreScreen({
  user,
  mode,
  access,
  waiting,
  nav,
  onRetryServer,
  onSignOut,
}: {
  user: SessionUser;
  mode: Mode;
  access: Access;
  waiting: number;
  nav: Nav;
  onRetryServer: () => void;
  onSignOut: () => void;
}) {
  const relay = getRelay();
  const items: { show: boolean; icon: IconName; grad: GradName; label: string; hint: string; go: () => void }[] = [
    { show: access.committee, icon: "people", grad: "rose", label: "Committees", hint: "Members, orders and events", go: () => nav.push({ name: "committees" }) },
    { show: access.fdp, icon: "ribbon", grad: "teal", label: "Faculty Development", hint: "Programmes and certificates", go: () => nav.push({ name: "fdps" }) },
    { show: access.studyMaterial, icon: "library", grad: "violet", label: "Study Materials", hint: "Notes, manuals, question papers", go: () => nav.setTab("study") },
    { show: access.stock, icon: "add-circle", grad: "cyan", label: "New stock entry", hint: "Receipt, issue or adjustment", go: () => nav.push({ name: "entry" }) },
    { show: access.stock, icon: "barcode", grad: "teal", label: "Serial numbers", hint: "Each unit and its location", go: () => nav.push({ name: "serials" }) },
    { show: access.reports, icon: "pulse", grad: "green", label: "Live stock register", hint: "Every item across all locations", go: () => nav.push({ name: "live" }) },
    { show: access.reports, icon: "pie-chart", grad: "violet", label: "Group summary", hint: "Indented, received, issued, balance", go: () => nav.push({ name: "groups" }) },
    { show: access.indent, icon: "clipboard", grad: "amber", label: "Indents", hint: "Requests and their stage", go: () => nav.push({ name: "indents" }) },
    { show: access.daybook, icon: "calendar", grad: "rose", label: "Day book", hint: "KFC Form 16 entries", go: () => nav.push({ name: "daybook" }) },
    { show: !!relay, icon: "cloud-upload", grad: "blue", label: "Google Sheet sync", hint: waiting ? `${waiting} waiting to send` : "Entries sent remotely", go: () => nav.push({ name: "sync" }) },
  ];

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Gradient name="cyan" style={{ borderRadius: 22, padding: 18, flexDirection: "row", alignItems: "center" }}>
        <Avatar name={user.fullName || user.username} size={60} />
        <View style={{ marginLeft: 14, flex: 1 }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 19 }}>{user.fullName || user.username}</Text>
          <Text style={{ color: "rgba(255,255,255,0.85)", marginTop: 2 }}>@{user.username}</Text>
          <View style={{ flexDirection: "row", marginTop: 8 }}>
            <View style={{ backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>{user.roleName}</Text>
            </View>
          </View>
        </View>
      </Gradient>

      <SectionTitle>Sections</SectionTitle>
      {items
        .filter((i) => i.show)
        .map((i) => (
          <Pressable
            key={i.label}
            onPress={i.go}
            style={({ pressed }) => [
              { flexDirection: "row", alignItems: "center", backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.line, padding: 12, marginBottom: 8 },
              pressed && { backgroundColor: t.elevated },
            ]}
          >
            <IconTile grad={i.grad} icon={i.icon} size={42} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: t.fg, fontWeight: "700" }}>{i.label}</Text>
              <Text style={{ color: t.muted, fontSize: 12, marginTop: 1 }}>{i.hint}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={t.faint} />
          </Pressable>
        ))}

      <SectionTitle>Connection</SectionTitle>
      <View style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.line, padding: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: mode === "server" ? t.success : t.warning, marginRight: 8 }} />
          <Text style={{ color: t.fg, fontWeight: "700" }}>
            {mode === "server" ? "Connected to the office server" : "Working through the Google Sheet"}
          </Text>
        </View>
        <Text style={{ color: t.muted, fontSize: 12, marginTop: 6 }}>Server: {getServerUrl()}</Text>
        <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>
          Remote access: {relay ? `until ${new Date(relay.expiresAt).toLocaleDateString("en-IN")}` : "not set up"}
        </Text>
        <Pressable onPress={onRetryServer} style={{ marginTop: 12, flexDirection: "row", alignItems: "center" }}>
          <Ionicons name="refresh" size={16} color={t.accent} />
          <Text style={{ color: t.accent, fontWeight: "700", marginLeft: 6 }}>Reconnect</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={onSignOut}
        style={({ pressed }) => [
          { marginTop: 22, flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: 14, paddingVertical: 14, backgroundColor: `${t.danger}22`, borderWidth: 1, borderColor: `${t.danger}55` },
          pressed && { opacity: 0.8 },
        ]}
      >
        <Ionicons name="log-out-outline" size={18} color={t.danger} />
        <Text style={{ color: t.danger, fontWeight: "800", marginLeft: 8 }}>Sign out</Text>
      </Pressable>
      <Text style={{ color: t.faint, textAlign: "center", marginTop: 16, fontSize: 11 }}>GPCN Stock · version 1.5.0</Text>
    </ScrollView>
  );
}
