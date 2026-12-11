import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { BarList, PairedBars, ShareBar } from "../charts";
import {
  ErrorState,
  Grid,
  Hero,
  HeroStat,
  IconTile,
  ListCard,
  Loading,
  Panel,
  PillRow,
  SectionTitle,
  StatCard,
  useColumns,
  type IconName,
} from "../kit";
import { useLoad, type Access } from "../modules";
import type { Nav, Route } from "../nav";
import {
  INDENT_STATUS,
  PERIODS,
  fetchOverview,
  indentStatus,
  itemStatus,
  monthLabel,
  txnType,
  type PeriodKey,
  type StockOverview,
} from "../reports";
import { Fab, t, type GradName } from "../ui";

/**
 * The Stock tab: what's on hand, what moved in a chosen period, the trends
 * behind it, what's running out, and a door into every stock report this
 * role may open.
 */
export default function StockScreen({ access, nav }: { access: Access; nav: Nav }) {
  const [period, setPeriod] = useState<PeriodKey>("all");
  const reportCols = useColumns(3, 6);

  const reports: { show: boolean; icon: IconName; grad: GradName; label: string; route: Route }[] = [
    { show: true, icon: "list", grad: "cyan", label: "Ledger", route: { name: "ledger" } },
    { show: true, icon: "file-tray-stacked", grad: "blue", label: "Balances", route: { name: "balances" } },
    { show: true, icon: "barcode", grad: "teal", label: "Serial nos", route: { name: "serials" } },
    { show: access.reports, icon: "pulse", grad: "green", label: "Live stock", route: { name: "live" } },
    { show: access.reports, icon: "pie-chart", grad: "violet", label: "Group summary", route: { name: "groups" } },
    { show: access.indent, icon: "clipboard", grad: "amber", label: "Indents", route: { name: "indents" } },
    { show: access.daybook, icon: "calendar", grad: "rose", label: "Day book", route: { name: "daybook" } },
  ];

  return (
    <View style={{ flex: 1 }}>
      <Overview period={period} onPeriod={setPeriod} access={access} nav={nav}>
        <SectionTitle>Reports</SectionTitle>
        <Grid cols={reportCols} gap={8}>
          {reports
            .filter((r) => r.show)
            .map((r) => (
              <Pressable
                key={r.label}
                onPress={() => nav.push(r.route)}
                style={({ pressed }) => [{ alignItems: "center", marginBottom: 6 }, pressed && { opacity: 0.7 }]}
              >
                <IconTile grad={r.grad} icon={r.icon} size={54} />
                <Text style={{ color: t.fg, fontSize: 12, fontWeight: "600", marginTop: 6 }} numberOfLines={1}>
                  {r.label}
                </Text>
              </Pressable>
            ))}
        </Grid>
      </Overview>
      <Fab label="+ New entry" onPress={() => nav.push({ name: "entry" })} />
    </View>
  );
}

function Overview({
  period,
  onPeriod,
  access,
  nav,
  children,
}: {
  period: PeriodKey;
  onPeriod: (p: PeriodKey) => void;
  access: Access;
  nav: Nav;
  children: React.ReactNode;
}) {
  const { data, error, refreshing, reload, loading } = useLoad(() => fetchOverview(period), period);
  const o = data?.overview;

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
    >
      <Hero eyebrow="Stock management" title="Stock & Reports" subtitle="Live from the office server">
        {o ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            <HeroStat icon="cube" value={o.totals.on_hand.toLocaleString("en-IN")} label="Units on hand" />
            <HeroStat icon="pricetags" value={String(o.totals.items)} label="Items" />
            <HeroStat icon="book" value={String(o.totals.books)} label="Stock books" />
            <HeroStat icon="location" value={String(o.totals.locations)} label="Locations" />
          </View>
        ) : null}
      </Hero>

      {children}

      <SectionTitle>Movement</SectionTitle>
      <PillRow options={PERIODS} value={period} onChange={onPeriod} />

      {loading ? <Loading /> : null}
      {error && !o ? <ErrorState message={error} onRetry={reload} /> : null}
      {o ? <Body o={o} access={access} nav={nav} /> : null}
    </ScrollView>
  );
}

function Body({ o, access, nav }: { o: StockOverview; access: Access; nav: Nav }) {
  const cols = useColumns(2, 4);
  const { totals } = o;
  const fmt = (n: number) => n.toLocaleString("en-IN");

  return (
    <View>
      <Grid cols={cols}>
        <StatCard grad="green" icon="arrow-down-circle" value={fmt(totals.received)} label="Received" onPress={() => nav.push({ name: "ledger" })} />
        <StatCard grad="amber" icon="arrow-up-circle" value={fmt(totals.issued)} label="Issued" onPress={() => nav.push({ name: "ledger" })} />
        <StatCard grad="ocean" icon="swap-horizontal" value={fmt(totals.transferred)} label="Transferred" />
        <StatCard grad="rose" icon="trash" value={fmt(totals.written_off)} label="Written off" />
        <StatCard grad="blue" icon="receipt" value={fmt(totals.txns)} label="Transactions" onPress={() => nav.push({ name: "ledger" })} />
        <StatCard grad="slate" icon="alert-circle" value={totals.empty_books} label="Empty stock books" onPress={() => nav.push({ name: "balances" })} />
      </Grid>

      <Panel title="Receipts vs issues" subtitle="Units moved per month, last 12 months">
        <PairedBars
          data={o.months.map((m) => ({ label: monthLabel(m.month), a: m.received, b: m.issued }))}
          a={{ label: "Received", color: t.success }}
          b={{ label: "Issued", color: t.warning }}
        />
      </Panel>

      {o.statuses.length ? (
        <Panel title="Condition of items received" subtitle="Units by status on receipt">
          <ShareBar parts={o.statuses.map((s) => ({ label: itemStatus(s.label).label, value: s.qty, color: itemStatus(s.label).color }))} />
        </Panel>
      ) : null}

      {o.types.length ? (
        <Panel title="Transactions by type" subtitle="Units moved · entries">
          <BarList
            rows={o.types.map((x) => ({ label: txnType(x.label).label, value: x.qty, color: txnType(x.label).color, note: `${x.entries} entries` }))}
          />
        </Panel>
      ) : null}

      <Panel title="Stock by location" subtitle="Units on hand now">
        <BarList rows={o.locations.map((l) => ({ label: l.label, value: l.qty, note: `${l.books} books` }))} color={t.accent} />
      </Panel>

      <Panel title="Most stocked items" subtitle="Units on hand across all locations">
        <BarList rows={o.topItems.map((i) => ({ label: i.label, value: i.qty }))} color="#818cf8" />
      </Panel>

      {access.indent && o.indents.length ? (
        <Panel
          title="Indent pipeline"
          subtitle="Indents at each stage"
          action={
            <Pressable onPress={() => nav.push({ name: "indents" })} hitSlop={8}>
              <Text style={{ color: t.accent, fontWeight: "700" }}>Open</Text>
            </Pressable>
          }
        >
          <ShareBar
            parts={Object.keys(INDENT_STATUS).map((key) => ({
              label: indentStatus(key).label,
              value: o.indents.find((i) => i.label === key)?.entries ?? 0,
              color: indentStatus(key).color,
            }))}
          />
        </Panel>
      ) : null}

      {o.low.length ? (
        <>
          <SectionTitle>Running low</SectionTitle>
          {o.low.map((r) => (
            <ListCard
              key={r.id}
              lead={<IconTile grad={r.qty <= 0 ? "rose" : "amber"} icon={r.qty <= 0 ? "close-circle" : "warning"} size={40} />}
              title={r.item_name ?? "Item"}
              subtitle={r.location ?? undefined}
              trailing={<Text style={{ color: r.qty <= 0 ? t.danger : t.warning, fontWeight: "800", fontSize: 18 }}>{r.qty}</Text>}
              onPress={() => nav.push({ name: "stockbook", id: r.id })}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}
