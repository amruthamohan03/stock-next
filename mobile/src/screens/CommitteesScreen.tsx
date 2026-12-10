import { useMemo, useState } from "react";
import { FlatList, RefreshControl, ScrollView, Text, View } from "react-native";
import FilesSection from "../FilesSection";
import {
  Avatar,
  Chip,
  EmptyState,
  ErrorState,
  FilterPill,
  Gradient,
  Hero,
  HeroStat,
  IconTile,
  ListCard,
  Loading,
  SearchBar,
  SectionTitle,
} from "../kit";
import {
  COMMITTEE_TYPE,
  committeeType,
  fetchCommittee,
  fetchCommittees,
  memberRole,
  niceDate,
  useLoad,
  type Committee,
} from "../modules";
import type { Nav } from "../nav";
import { t } from "../ui";

/** Committees of the institution — colour-coded by type, with who leads them. */
export function CommitteesScreen({ nav }: { nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(fetchCommittees);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.rows ?? []).filter(
      (c) =>
        (!type || c.committee_type === type) &&
        (!q || `${c.name} ${c.convenor ?? ""} ${c.chairman ?? ""}`.toLowerCase().includes(q))
    );
  }, [data, search, type]);

  return (
    <FlatList
      data={rows}
      keyExtractor={(c) => String(c.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
      ListHeaderComponent={
        <View>
          <Hero grad="rose" eyebrow="Campus" title="Committees" subtitle={`${data?.rows.length ?? 0} committees constituted`} onBack={nav.pop} />
          <SearchBar value={search} onChange={setSearch} placeholder="Search committee or member…" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginBottom: 12 }}>
            <FilterPill text="All" on={!type} onPress={() => setType("")} />
            {Object.entries(COMMITTEE_TYPE).map(([key, v]) => (
              <FilterPill key={key} text={v.label} on={type === key} onPress={() => setType(type === key ? "" : key)} />
            ))}
          </ScrollView>
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="people-outline" title="No committees found" /> : undefined}
      renderItem={({ item }) => <CommitteeCard c={item} onPress={() => nav.push({ name: "committee", id: item.id })} />}
    />
  );
}

function CommitteeCard({ c, onPress }: { c: Committee; onPress: () => void }) {
  const type = committeeType(c.committee_type);
  const lead = c.convenor ? `Convenor: ${c.convenor}` : c.chairman ? `Chairman: ${c.chairman}` : "";
  return (
    <ListCard
      lead={<IconTile grad={type.grad} icon={type.icon} />}
      title={c.name}
      subtitle={[type.label, c.academic_year, lead].filter(Boolean).join(" · ")}
      onPress={onPress}
      footer={
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flexDirection: "row", marginRight: 10 }}>
            {c.member_avatars.slice(0, 5).map((m, i) => (
              <View key={`${m.name}-${i}`} style={{ marginLeft: i ? -10 : 0 }}>
                <Avatar name={m.name} size={28} />
              </View>
            ))}
          </View>
          <Chip text={`${c.member_count} members`} icon="people" color={t.accent} />
          <View style={{ width: 6 }} />
          {c.has_order ? <Chip text="Order" icon="checkmark-circle" color={t.success} /> : <Chip text="No order" color={t.warning} />}
        </View>
      }
    />
  );
}

/** One committee: its order, members by role, events and files. */
export function CommitteeDetailScreen({ id, nav }: { id: number; nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(() => fetchCommittee(id));
  const c = data?.committee;
  const type = committeeType(c?.committee_type ?? null);

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
    >
      <Hero grad={type.grad} eyebrow={`${type.label} committee`} title={c?.name ?? "Committee"} subtitle={c?.description ?? undefined} onBack={nav.pop}>
        {c ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            <HeroStat icon="calendar" value={c.academic_year || "—"} label="Academic year" />
            <HeroStat icon="people" value={String(data?.members.length ?? 0)} label="Members" />
            <HeroStat icon="document-text" value={c.order_no || "Not recorded"} label={c.order_date ? `Order · ${niceDate(c.order_date)}` : "Order"} />
          </View>
        ) : null}
      </Hero>

      {loading ? <Loading /> : null}
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}

      {data ? (
        <>
          <SectionTitle>Members ({data.members.length})</SectionTitle>
          {data.members.length === 0 ? (
            <EmptyState icon="person-add-outline" title="No members yet" />
          ) : (
            data.members.map((m) => {
              const role = memberRole(m.member_role);
              return (
                <ListCard
                  key={m.id}
                  lead={<Avatar name={m.member_name} size={42} />}
                  title={m.member_name}
                  subtitle={m.designation ?? undefined}
                  trailing={<Chip text={role.label} color={role.color} />}
                />
              );
            })
          )}

          {data.events.length ? (
            <>
              <SectionTitle>Events ({data.events.length})</SectionTitle>
              {data.events.map((e) => (
                <Gradient key={e.id} name="ocean" style={{ borderRadius: 16, padding: 14, marginBottom: 10 }}>
                  <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>{e.name}</Text>
                  {e.subtitle ? <Text style={{ color: "rgba(255,255,255,0.85)", marginTop: 2 }}>{e.subtitle}</Text> : null}
                  <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 12, marginTop: 6 }}>
                    {[niceDate(e.start_date), e.status].filter(Boolean).join(" · ")}
                  </Text>
                </Gradient>
              ))}
            </>
          ) : null}

          <FilesSection files={data.files} />
        </>
      ) : null}
    </ScrollView>
  );
}
