import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Mode, SessionUser } from "../api";
import {
  ErrorState,
  Gradient,
  Grid,
  Hero,
  IconTile,
  ListCard,
  Loading,
  SectionTitle,
  StatCard,
  useColumns,
  type IconName,
} from "../kit";
import { niceDate, useLoad, type Home } from "../modules";
import type { Nav } from "../nav";
import { t, type GradName } from "../ui";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/**
 * The dashboard: a cyan welcome banner, a grid of colour-coded counts for
 * every section this role may open, quick actions, and the latest stock
 * movements. Sections the role can't view are left out, as on the website.
 */
export default function HomeScreen({
  user,
  mode,
  waiting,
  nav,
  home,
  onRetryServer,
}: {
  user: SessionUser;
  mode: Mode;
  waiting: number;
  nav: Nav;
  /** Loaded by the app shell, which also needs it for the tab bar. */
  home: ReturnType<typeof useLoad<Home>>;
  onRetryServer: () => void;
}) {
  const name = user.fullName || user.username;

  if (mode === "relay") return <RelayHome name={name} waiting={waiting} nav={nav} onRetry={onRetryServer} />;
  return <OnlineHome name={name} role={user.roleName} waiting={waiting} nav={nav} home={home} />;
}

function OnlineHome({
  name,
  role,
  waiting,
  nav,
  home,
}: {
  name: string;
  role: string;
  waiting: number;
  nav: Nav;
  home: ReturnType<typeof useLoad<Home>>;
}) {
  const { data, error, refreshing, reload, loading } = home;

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
    >
      <Hero eyebrow="Dashboard" title={`${greeting()}, ${name.split(" ")[0]} 👋`} subtitle={`${role} · GPCN Stock & Campus`}>
        {data?.unread ? (
          <Pressable onPress={() => nav.setTab("chat")} style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
            <Ionicons name="chatbubbles" size={16} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "700", marginLeft: 6 }}>
              {data.unread} unread {data.unread === 1 ? "message" : "messages"}
            </Text>
          </Pressable>
        ) : null}
      </Hero>

      {loading ? <Loading /> : null}
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
      {data ? <Dashboard data={data} waiting={waiting} nav={nav} /> : null}
    </ScrollView>
  );
}

function Dashboard({ data, waiting, nav }: { data: Home; waiting: number; nav: Nav }) {
  const { access, counts } = data;
  const statCols = useColumns(2, 4);
  const actionCols = useColumns(3, 6);
  const cards: { show: boolean; grad: GradName; icon: IconName; value: number; label: string; go?: () => void }[] = [
    { show: access.stock, grad: "cyan", icon: "cube", value: counts.units, label: "Units in stock", go: () => nav.setTab("stock") },
    { show: access.stock, grad: "blue", icon: "pricetags", value: counts.items, label: "Items", go: () => nav.setTab("stock") },
    { show: access.stock, grad: "green", icon: "swap-horizontal", value: counts.transactions, label: "Transactions", go: () => nav.setTab("stock") },
    { show: access.stock, grad: "amber", icon: "clipboard", value: counts.indents, label: "Indents", go: access.indent ? () => nav.push({ name: "indents" }) : undefined },
    { show: access.studyMaterial, grad: "violet", icon: "book", value: counts.materials, label: "Study materials", go: () => nav.setTab("study") },
    { show: access.committee, grad: "rose", icon: "people", value: counts.committees, label: "Committees", go: () => nav.push({ name: "committees" }) },
    { show: access.fdp, grad: "teal", icon: "ribbon", value: counts.fdps, label: "FDP programmes", go: () => nav.push({ name: "fdps" }) },
    { show: access.committee, grad: "ocean", icon: "calendar", value: counts.events, label: "Events", go: () => nav.push({ name: "committees" }) },
    { show: true, grad: "slate", icon: "person", value: counts.staff, label: "Staff" },
    { show: true, grad: "green", icon: "business", value: counts.departments, label: "Departments" },
  ];

  const actions: { show: boolean; icon: IconName; grad: GradName; label: string; go: () => void }[] = [
    { show: access.stock, icon: "add-circle", grad: "cyan", label: "New entry", go: () => nav.push({ name: "entry" }) },
    { show: access.stock, icon: "bar-chart", grad: "teal", label: "Reports", go: () => nav.setTab("stock") },
    { show: access.stock, icon: "file-tray-stacked", grad: "blue", label: "Balances", go: () => nav.push({ name: "balances" }) },
    { show: access.studyMaterial, icon: "library", grad: "violet", label: "Materials", go: () => nav.setTab("study") },
    { show: access.chat, icon: "chatbubbles", grad: "green", label: "Chat", go: () => nav.setTab("chat") },
    { show: access.committee, icon: "people", grad: "rose", label: "Committees", go: () => nav.push({ name: "committees" }) },
    { show: access.fdp, icon: "ribbon", grad: "amber", label: "FDP", go: () => nav.push({ name: "fdps" }) },
    { show: true, icon: "cloud-upload", grad: "slate", label: waiting ? `Sync (${waiting})` : "Sync", go: () => nav.push({ name: "sync" }) },
  ];

  return (
    <View>
      <SectionTitle>Overview</SectionTitle>
      <Grid cols={statCols}>
        {cards
          .filter((c) => c.show)
          .map((c) => (
            <StatCard key={c.label} grad={c.grad} icon={c.icon} value={c.value} label={c.label} onPress={c.go} />
          ))}
      </Grid>

      <SectionTitle>Quick actions</SectionTitle>
      <Grid cols={actionCols} gap={8}>
        {actions
          .filter((a) => a.show)
          .map((a) => (
            <Pressable key={a.label} onPress={a.go} style={({ pressed }) => [{ alignItems: "center", marginBottom: 6 }, pressed && { opacity: 0.7 }]}>
              <IconTile grad={a.grad} icon={a.icon} size={54} />
              <Text style={{ color: t.fg, fontSize: 12, fontWeight: "600", marginTop: 6 }} numberOfLines={1}>
                {a.label}
              </Text>
            </Pressable>
          ))}
      </Grid>

      {access.stock && data.recent.length ? (
        <>
          <SectionTitle
            action={
              <Pressable onPress={() => nav.setTab("stock")} hitSlop={8}>
                <Text style={{ color: t.accent, fontWeight: "700" }}>See all</Text>
              </Pressable>
            }
          >
            Recent stock activity
          </SectionTitle>
          {data.recent.map((r) => {
            const out = !!r.issue_qty;
            return (
              <ListCard
                key={r.id}
                lead={<IconTile grad={out ? "amber" : "green"} icon={out ? "arrow-up" : "arrow-down"} size={40} />}
                title={r.item_name ?? "Item"}
                subtitle={`${niceDate(r.transaction_date)}${r.location ? ` · ${r.location}` : ""}`}
                trailing={
                  <Text style={{ color: out ? t.warning : t.success, fontWeight: "800", fontSize: 16 }}>
                    {out ? "−" : "+"}
                    {r.issue_qty || r.receipt_qty || 0}
                  </Text>
                }
              />
            );
          })}
        </>
      ) : null}
    </View>
  );
}

/** Away from the office server: only what works through the Google Sheet. */
function RelayHome({ name, waiting, nav, onRetry }: { name: string; waiting: number; nav: Nav; onRetry: () => void }) {
  const cols = useColumns(2, 4);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Hero grad="ocean" eyebrow="Remote mode" title={`${greeting()}, ${name.split(" ")[0]}`} subtitle="Working through the Google Sheet" />
      <Gradient name="slate" style={{ borderRadius: 18, padding: 16, flexDirection: "row", alignItems: "center" }}>
        <Ionicons name="cloud-offline" size={28} color="#fff" />
        <Text style={{ color: "#fff", flex: 1, marginLeft: 12, lineHeight: 19 }}>
          The office server is out of reach. Stock entries and stock levels still work; study materials, chat,
          committees and FDP need the server.
        </Text>
      </Gradient>
      <SectionTitle>What you can do</SectionTitle>
      <Grid cols={cols}>
        <StatCard grad="cyan" icon="add-circle" value="New" label="Stock entry" onPress={() => nav.push({ name: "entry" })} />
        <StatCard grad="green" icon="cube" value="Levels" label="Stock levels" onPress={() => nav.setTab("stock")} />
        <StatCard grad="amber" icon="cloud-upload" value={waiting} label="Waiting to send" onPress={() => nav.push({ name: "sync" })} />
        <StatCard grad="violet" icon="refresh" value="Retry" label="Office server" onPress={onRetry} />
      </Grid>
    </ScrollView>
  );
}
