import { useMemo, useState } from "react";
import { FlatList, RefreshControl, ScrollView, Text, View } from "react-native";
import type { StockRow } from "../api";
import { Meter } from "../charts";
import {
  Chip,
  EmptyState,
  ErrorState,
  Figures,
  FilterPill,
  Hero,
  HeroStat,
  IconTile,
  ListCard,
  Loading,
  PillRow,
  SearchBar,
} from "../kit";
import { niceDate, useLoad } from "../modules";
import type { Nav } from "../nav";
import {
  INDENT_STATUS,
  PERIODS,
  fetchBalances,
  fetchDaybook,
  fetchGroupSummary,
  fetchIndents,
  fetchItemLedger,
  fetchLiveStock,
  indentStatus,
  itemStatus,
  rupees,
  txnType,
  type DaybookEntry,
  type GroupSummary,
  type Indent,
  type LiveStock,
  type PeriodKey,
  type StockBalance,
} from "../reports";
import { t, type GradName } from "../ui";

const fmt = (n: number) => n.toLocaleString("en-IN");
/** A stable empty list, so memos keyed on rows don't rerun while loading. */
const NONE: never[] = [];
const refresher = (refreshing: boolean, reload: () => void) => (
  <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />
);
const contains = (q: string, ...fields: (string | null | undefined)[]) =>
  !q || fields.some((f) => (f ?? "").toLowerCase().includes(q));

/* ------------------------------------------------------- transaction card */

/** One stock movement: item, date, location, signed quantity, running balance, tags. */
export function TxnCard({
  row,
  showItem = true,
  onPress,
}: {
  row: StockRow;
  showItem?: boolean;
  /** Opens the entry (to edit it). */
  onPress?: () => void;
}) {
  const type = txnType(row.transaction_type);
  const out = !!row.issue_qty;
  const qty = row.receipt_qty || row.issue_qty || 0;
  const status = row.item_status ? itemStatus(row.item_status) : null;

  return (
    <ListCard
      lead={<IconTile grad={out ? "amber" : "green"} icon={type.icon} size={40} />}
      title={showItem ? row.item_name ?? "Item" : type.label}
      subtitle={`${niceDate(row.transaction_date)}${row.location ? ` · ${row.location}` : ""}`}
      onPress={onPress}
      trailing={
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ color: out ? t.warning : t.success, fontWeight: "800", fontSize: 17 }}>
            {out ? "−" : "+"}
            {qty}
          </Text>
          <Text style={{ color: t.faint, fontSize: 11 }}>bal {row.balance_qty ?? 0}</Text>
        </View>
      }
      footer={
        <View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {showItem ? <Chip text={type.label} color={type.color} /> : null}
            {status ? <Chip text={status.label} color={status.color} /> : null}
            {row.to_name ? <Chip text={`→ ${row.to_name}`} color={t.muted} /> : null}
            {row.from_name ? <Chip text={`← ${row.from_name}`} color={t.muted} /> : null}
          </View>
          {row.remarks ? <Text style={{ color: t.faint, fontSize: 12, marginTop: 8 }}>{row.remarks}</Text> : null}
        </View>
      }
    />
  );
}

/* --------------------------------------------------------- stock balances */

type BalanceFilter = "all" | "low" | "empty";
const BALANCE_FILTERS: { key: BalanceFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "low", label: "Low (≤ 2)" },
  { key: "empty", label: "Empty" },
];

/** Every stock book (item at a location) with its opening and current balance. */
export function BalancesScreen({ nav }: { nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(fetchBalances);
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("");
  const [filter, setFilter] = useState<BalanceFilter>("all");

  const all = data?.rows ?? NONE;
  const locations = useMemo(() => [...new Set(all.map((r) => r.location ?? "—"))].sort(), [all]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((r) => {
      const bal = r.current_balance ?? 0;
      return (
        (!location || (r.location ?? "—") === location) &&
        (filter === "all" || (filter === "low" ? bal <= 2 : bal <= 0)) &&
        contains(q, r.item_name, r.location)
      );
    });
  }, [all, search, location, filter]);
  const units = rows.reduce((n, r) => n + (r.current_balance ?? 0), 0);

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={refresher(refreshing, reload)}
      ListHeaderComponent={
        <View>
          <Hero grad="blue" eyebrow="Stock books" title="Stock Balances" subtitle="What is on hand, item by item and place by place" onBack={nav.pop}>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
              <HeroStat icon="book" value={fmt(rows.length)} label="Stock books" />
              <HeroStat icon="cube" value={fmt(units)} label="Units on hand" />
            </View>
          </Hero>
          <SearchBar value={search} onChange={setSearch} placeholder="Search item or location…" />
          <View style={{ height: 12 }} />
          <PillRow options={BALANCE_FILTERS} value={filter} onChange={setFilter} />
          {locations.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <FilterPill text="All locations" on={!location} onPress={() => setLocation("")} />
              {locations.map((l) => (
                <FilterPill key={l} text={l} on={location === l} onPress={() => setLocation(location === l ? "" : l)} />
              ))}
            </ScrollView>
          ) : null}
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="cube-outline" title="No stock books match" text="Try another search or filter." /> : undefined}
      renderItem={({ item }) => <BalanceCard row={item} onPress={() => nav.push({ name: "stockbook", id: item.id })} />}
    />
  );
}

function BalanceCard({ row, onPress }: { row: StockBalance; onPress: () => void }) {
  const bal = row.current_balance ?? 0;
  const open = row.opening_balance ?? 0;
  const grad: GradName = bal <= 0 ? "rose" : bal <= 2 ? "amber" : "green";
  const color = bal <= 0 ? t.danger : bal <= 2 ? t.warning : t.success;
  return (
    <ListCard
      lead={<IconTile grad={grad} icon="cube" size={42} />}
      title={row.item_name ?? "Item"}
      subtitle={`${row.location ?? "—"} · opening ${open}`}
      trailing={
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ color, fontWeight: "800", fontSize: 20 }}>{bal}</Text>
          <Text style={{ color: t.faint, fontSize: 10 }}>on hand</Text>
        </View>
      }
      onPress={onPress}
    />
  );
}

/* ------------------------------------------------------------ item ledger */

/** Every movement of one item at one location, newest first. */
export function ItemLedgerScreen({ id, nav }: { id: number; nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(() => fetchItemLedger(id));
  const rows = data?.rows ?? [];
  const received = rows.reduce((n, r) => n + (r.receipt_qty ?? 0), 0);
  const issued = rows.reduce((n, r) => n + (r.issue_qty ?? 0), 0);

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={refresher(refreshing, reload)}
      ListHeaderComponent={
        <View>
          <Hero
            grad="teal"
            eyebrow="Item ledger"
            title={data?.book.item_name ?? "Stock book"}
            subtitle={data?.book.location ?? undefined}
            onBack={nav.pop}
          >
            {data ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                <HeroStat icon="flag" value={fmt(data.book.opening_balance ?? 0)} label="Opening" />
                <HeroStat icon="cube" value={fmt(data.book.current_balance ?? 0)} label="On hand" />
                <HeroStat icon="arrow-down" value={fmt(received)} label="Received" />
                <HeroStat icon="arrow-up" value={fmt(issued)} label="Issued" />
              </View>
            ) : null}
          </Hero>
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="swap-horizontal" title="No movements yet" text="Nothing has been received or issued here." /> : undefined}
      renderItem={({ item }) => <TxnCard row={item} showItem={false} onPress={() => nav.push({ name: "edit", id: item.id })} />}
    />
  );
}

/* ------------------------------------------------------ live stock register */

type LiveSort = "name" | "balance" | "recent" | "low";
const LIVE_SORTS: { key: LiveSort; label: string }[] = [
  { key: "name", label: "A–Z" },
  { key: "balance", label: "Most stock" },
  { key: "low", label: "Least stock" },
  { key: "recent", label: "Recently moved" },
];

/** The live stock register: per item, opening, received, issued, transferred and on hand. */
export function LiveStockScreen({ nav }: { nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(fetchLiveStock);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<LiveSort>("name");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (data?.rows ?? []).filter((r) => contains(q, r.item_name, r.locations_list));
    const time = (r: LiveStock) => (r.last_transaction_date ? new Date(r.last_transaction_date).getTime() : 0);
    const by: Record<LiveSort, (a: LiveStock, b: LiveStock) => number> = {
      name: (a, b) => (a.item_name ?? "").localeCompare(b.item_name ?? ""),
      balance: (a, b) => b.current_balance - a.current_balance,
      low: (a, b) => a.current_balance - b.current_balance,
      recent: (a, b) => time(b) - time(a),
    };
    return [...list].sort(by[sort]);
  }, [data, search, sort]);

  const totals = (data?.rows ?? []).reduce(
    (a, r) => ({ onHand: a.onHand + r.current_balance, received: a.received + r.total_receipt }),
    { onHand: 0, received: 0 }
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.item_id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={refresher(refreshing, reload)}
      ListHeaderComponent={
        <View>
          <Hero grad="green" eyebrow="Report" title="Live Stock Register" subtitle="Every item, all locations together" onBack={nav.pop}>
            {data ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                <HeroStat icon="pricetags" value={fmt(data.rows.length)} label="Items" />
                <HeroStat icon="cube" value={fmt(totals.onHand)} label="On hand" />
                <HeroStat icon="arrow-down" value={fmt(totals.received)} label="Received" />
              </View>
            ) : null}
          </Hero>
          <SearchBar value={search} onChange={setSearch} placeholder="Search item or location…" />
          <View style={{ height: 12 }} />
          <PillRow options={LIVE_SORTS} value={sort} onChange={setSort} />
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="pulse" title="No items match" text="Try another search." /> : undefined}
      renderItem={({ item }) => <LiveCard row={item} />}
    />
  );
}

function LiveCard({ row }: { row: LiveStock }) {
  const inflow = row.opening_balance + row.total_receipt;
  const color = row.current_balance <= 0 ? t.danger : row.current_balance <= 2 ? t.warning : t.success;
  return (
    <View style={{ backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={{ color: t.fg, fontWeight: "700", fontSize: 15 }}>{row.item_name ?? "Item"}</Text>
          <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }} numberOfLines={2}>
            {row.locations_list ?? "—"}
            {row.last_transaction_date ? ` · last moved ${niceDate(row.last_transaction_date)}` : ""}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ color, fontWeight: "800", fontSize: 22 }}>{fmt(row.current_balance)}</Text>
          <Text style={{ color: t.faint, fontSize: 10 }}>on hand</Text>
        </View>
      </View>
      <Meter value={row.current_balance} max={inflow} color={color} />
      <View style={{ height: 10 }} />
      <Figures
        items={[
          { label: "Opening", value: row.opening_balance },
          { label: "Received", value: row.total_receipt, color: t.success },
          { label: "Issued", value: row.total_issued, color: t.warning },
          { label: "Transferred", value: row.transferred_qty, color: "#38bdf8" },
        ]}
      />
      {row.working_receipt || row.not_working_receipt ? (
        <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
          {row.working_receipt ? <Chip icon="checkmark-circle" text={`${row.working_receipt} working`} color={t.success} /> : null}
          {row.not_working_receipt ? <Chip icon="warning" text={`${row.not_working_receipt} not working`} color={t.warning} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------- group summary */

/** Group-wise summary: indented, received, issued, transferred, written off, balance. */
export function GroupSummaryScreen({ nav }: { nav: Nav }) {
  const [period, setPeriod] = useState<PeriodKey>("all");
  const { data, error, refreshing, reload, loading } = useLoad(() => fetchGroupSummary(period), period);
  const [search, setSearch] = useState("");

  const all = data?.rows ?? NONE;
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((r) => contains(q, r.group_name));
  }, [all, search]);
  const sum = all.reduce(
    (a, r) => ({ items: a.items + r.total_items, received: a.received + r.total_received, balance: a.balance + r.total_balance, indented: a.indented + r.total_indented }),
    { items: 0, received: 0, balance: 0, indented: 0 }
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.group_name}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={refresher(refreshing, reload)}
      ListHeaderComponent={
        <View>
          <Hero grad="violet" eyebrow="Report" title="Group Summary" subtitle="Stock by item group, indent to balance" onBack={nav.pop}>
            {data ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                <HeroStat icon="layers" value={fmt(all.length)} label="Groups" />
                <HeroStat icon="hourglass" value={fmt(sum.indented)} label="Awaiting receipt" />
                <HeroStat icon="arrow-down" value={fmt(sum.received)} label="Received" />
                <HeroStat icon="cube" value={fmt(sum.balance)} label="Balance" />
              </View>
            ) : null}
          </Hero>
          <PillRow options={PERIODS} value={period} onChange={setPeriod} />
          <SearchBar value={search} onChange={setSearch} placeholder="Search group…" />
          <View style={{ height: 12 }} />
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="pie-chart-outline" title="Nothing in this period" text="Pick a longer period or another search." /> : undefined}
      renderItem={({ item }) => <GroupCard row={item} />}
    />
  );
}

function GroupCard({ row }: { row: GroupSummary }) {
  return (
    <View style={{ backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
        <IconTile grad="violet" icon="layers" size={36} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={{ color: t.fg, fontWeight: "700", fontSize: 14 }} numberOfLines={2}>
            {row.group_name}
          </Text>
          <Text style={{ color: t.faint, fontSize: 11 }}>
            {row.total_items} {row.total_items === 1 ? "item" : "items"}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ color: t.accent, fontWeight: "800", fontSize: 20 }}>{fmt(row.total_balance)}</Text>
          <Text style={{ color: t.faint, fontSize: 10 }}>balance</Text>
        </View>
      </View>
      <Figures
        items={[
          { label: "Indented", value: row.total_indented, color: "#a78bfa" },
          { label: "Received", value: row.total_received, color: t.success },
          { label: "Issued", value: row.total_issued, color: t.warning },
          { label: "Transfer", value: row.total_transferred, color: "#38bdf8" },
          { label: "Written off", value: row.total_written_off, color: t.danger },
        ]}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- indents */

/** Indents with their stage, department, lines and quantity. */
export function IndentsScreen({ nav }: { nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(fetchIndents);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");

  const all = data?.rows ?? NONE;
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of all) c[r.status ?? "CREATED"] = (c[r.status ?? "CREATED"] ?? 0) + 1;
    return c;
  }, [all]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter(
      (r) => (!status || (r.status ?? "CREATED") === status) && contains(q, r.indent_no, r.department_name, r.purpose)
    );
  }, [all, search, status]);

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={refresher(refreshing, reload)}
      ListHeaderComponent={
        <View>
          <Hero grad="amber" eyebrow="Indent book" title="Indents" subtitle="Requests for stock, from created to received" onBack={nav.pop}>
            {data ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                <HeroStat icon="clipboard" value={fmt(all.length)} label="Indents" />
                <HeroStat icon="hourglass" value={fmt(all.length - (counts.RECEIVED ?? 0))} label="Open" />
                <HeroStat icon="checkmark-done" value={fmt(counts.RECEIVED ?? 0)} label="Received" />
                <HeroStat icon="cube" value={fmt(all.reduce((n, r) => n + r.total_qty, 0))} label="Units asked" />
              </View>
            ) : null}
          </Hero>
          <SearchBar value={search} onChange={setSearch} placeholder="Search indent no, department or purpose…" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 12 }}>
            <FilterPill text={`All · ${all.length}`} on={!status} onPress={() => setStatus("")} />
            {Object.entries(INDENT_STATUS).map(([key, v]) => (
              <FilterPill key={key} text={`${v.label} · ${counts[key] ?? 0}`} on={status === key} onPress={() => setStatus(status === key ? "" : key)} />
            ))}
          </ScrollView>
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="clipboard-outline" title="No indents match" text="Try another search or stage." /> : undefined}
      renderItem={({ item }) => <IndentCard row={item} />}
    />
  );
}

function IndentCard({ row }: { row: Indent }) {
  const st = indentStatus(row.status);
  return (
    <ListCard
      lead={<IconTile grad={st.grad} icon={st.icon} size={42} />}
      title={`Indent ${row.indent_no ?? `#${row.id}`}`}
      subtitle={[row.department_name, niceDate(row.indent_date)].filter(Boolean).join(" · ")}
      trailing={
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ color: t.fg, fontWeight: "800", fontSize: 17 }}>{fmt(row.total_qty)}</Text>
          <Text style={{ color: t.faint, fontSize: 10 }}>units</Text>
        </View>
      }
      footer={
        <View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Chip text={st.label} color={st.color} />
            <Chip text={`${row.item_count} ${row.item_count === 1 ? "line" : "lines"}`} color={t.muted} />
            <Chip text={row.item_type === "C" ? "Consumable" : "Non-consumable"} color={t.muted} />
            {row.has_bill ? <Chip icon="document-attach" text="Bill attached" color={t.accent} /> : null}
          </View>
          {row.purpose ? <Text style={{ color: t.faint, fontSize: 12, marginTop: 8 }}>{row.purpose}</Text> : null}
        </View>
      }
    />
  );
}

/* --------------------------------------------------------------- day book */

/** Day Book (KFC Form 16) entries: page, date, supplier, lines and amounts. */
export function DaybookScreen({ nav }: { nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(fetchDaybook);
  const [search, setSearch] = useState("");

  const all = data?.rows ?? NONE;
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((r) => contains(q, r.page_no, r.provider_name, r.invoice_ref, r.issued_to_name, r.stockbook_name));
  }, [all, search]);
  const sum = all.reduce(
    (a, r) => ({ receipt: a.receipt + r.total_receipt_amt, issue: a.issue + r.total_issue_amt }),
    { receipt: 0, issue: 0 }
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={refresher(refreshing, reload)}
      ListHeaderComponent={
        <View>
          <Hero grad="rose" eyebrow="KFC Form 16" title="Day Book" subtitle="Receipts and issues of stores, page by page" onBack={nav.pop}>
            {data ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                <HeroStat icon="document-text" value={fmt(all.length)} label="Entries" />
                <HeroStat icon="arrow-down" value={rupees(sum.receipt)} label="Received value" />
                <HeroStat icon="arrow-up" value={rupees(sum.issue)} label="Issued value" />
              </View>
            ) : null}
          </Hero>
          <SearchBar value={search} onChange={setSearch} placeholder="Search page, supplier or invoice…" />
          <View style={{ height: 12 }} />
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="calendar-outline" title="No day book entries" text="Entries made on the website appear here." /> : undefined}
      renderItem={({ item }) => <DaybookCard row={item} />}
    />
  );
}

function DaybookCard({ row }: { row: DaybookEntry }) {
  return (
    <ListCard
      lead={<IconTile grad="rose" icon="calendar" size={42} />}
      title={`Page ${row.page_no ?? "—"}${row.stockbook_name ? ` · ${row.stockbook_name}` : ""}`}
      subtitle={[niceDate(row.document_date), row.provider_name ?? row.issued_to_name].filter(Boolean).join(" · ")}
      footer={
        <View>
          <Figures
            items={[
              { label: "Receipt lines", value: row.receipt_lines, color: t.success },
              { label: "Issue lines", value: row.issue_lines, color: t.warning },
              { label: "Received", value: rupees(row.total_receipt_amt) },
              { label: "Issued", value: rupees(row.total_issue_amt) },
            ]}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {row.invoice_ref ? <Chip icon="receipt" text={`Invoice ${row.invoice_ref}`} color={t.muted} /> : null}
            {row.verifier_name ? <Chip icon="shield-checkmark" text={row.verifier_name} color={t.success} /> : null}
          </View>
        </View>
      }
    />
  );
}
