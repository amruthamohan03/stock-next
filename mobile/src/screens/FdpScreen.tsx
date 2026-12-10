import { useMemo, useState } from "react";
import { FlatList, RefreshControl, ScrollView, Text, View } from "react-native";
import FilesSection from "../FilesSection";
import {
  Chip,
  EmptyState,
  ErrorState,
  FilterPill,
  Hero,
  HeroStat,
  IconTile,
  InfoRow,
  ListCard,
  Loading,
  SearchBar,
  SectionTitle,
} from "../kit";
import {
  FDP_MODE,
  fdpDays,
  fdpMode,
  fetchFdp,
  fetchFdps,
  niceDate,
  topicList,
  useLoad,
  type Fdp,
} from "../modules";
import type { Nav } from "../nav";
import { t } from "../ui";

function dateRange(f: Fdp) {
  if (!f.start_date) return "";
  const same = !f.end_date || f.end_date === f.start_date;
  return same ? niceDate(f.start_date) : `${niceDate(f.start_date)} – ${niceDate(f.end_date)}`;
}

/** Faculty development programmes attended by staff. */
export function FdpScreen({ nav }: { nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(fetchFdps);
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.rows ?? []).filter(
      (f) =>
        (!mode || f.mode === mode) &&
        (!q ||
          `${f.title} ${f.faculty_name ?? ""} ${f.staff_name ?? ""} ${f.organizer ?? ""} ${f.topics ?? ""}`
            .toLowerCase()
            .includes(q))
    );
  }, [data, search, mode]);

  const certified = (data?.rows ?? []).filter((f) => f.has_certificate).length;

  return (
    <FlatList
      data={rows}
      keyExtractor={(f) => String(f.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
      ListHeaderComponent={
        <View>
          <Hero grad="teal" eyebrow="Professional growth" title="Faculty Development" onBack={nav.pop}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              <HeroStat icon="ribbon" value={String(data?.rows.length ?? 0)} label="Programmes" />
              <HeroStat icon="checkmark-done" value={String(certified)} label="With certificate" />
            </View>
          </Hero>
          <SearchBar value={search} onChange={setSearch} placeholder="Search title, faculty, organizer…" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginBottom: 12 }}>
            <FilterPill text="All modes" on={!mode} onPress={() => setMode("")} />
            {Object.entries(FDP_MODE).map(([key, v]) => (
              <FilterPill key={key} text={v.label} on={mode === key} onPress={() => setMode(mode === key ? "" : key)} />
            ))}
          </ScrollView>
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="ribbon-outline" title="No programmes found" /> : undefined}
      renderItem={({ item }) => {
        const m = fdpMode(item.mode);
        return (
          <ListCard
            lead={<IconTile grad={m.grad} icon={m.icon} />}
            title={item.title}
            subtitle={[item.faculty_name || item.staff_name, dateRange(item)].filter(Boolean).join(" · ")}
            onPress={() => nav.push({ name: "fdp", id: item.id })}
            footer={
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Chip text={m.label} color={t.accent} />
                {fdpDays(item.start_date, item.end_date) ? (
                  <Chip text={fdpDays(item.start_date, item.end_date)} icon="time" color="#a78bfa" />
                ) : null}
                {item.has_certificate ? (
                  <Chip text="Certificate" icon="checkmark-circle" color={t.success} />
                ) : (
                  <Chip text="No certificate" color={t.warning} />
                )}
              </View>
            }
          />
        );
      }}
    />
  );
}

/** One programme: dates, organizer, topics and the certificate. */
export function FdpDetailScreen({ id, nav }: { id: number; nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(() => fetchFdp(id));
  const f = data?.fdp;
  const m = fdpMode(f?.mode ?? null);
  const topics = topicList(f?.topics ?? null);

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
    >
      <Hero grad={m.grad} eyebrow={`${m.label} FDP`} title={f?.title ?? "Programme"} onBack={nav.pop}>
        {f ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            <HeroStat icon="calendar" value={dateRange(f) || "—"} label="Dates" />
            <HeroStat icon="time" value={fdpDays(f.start_date, f.end_date) || "—"} label="Duration" />
          </View>
        ) : null}
      </Hero>

      {loading ? <Loading /> : null}
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}

      {f && data ? (
        <>
          <View style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.line, padding: 12 }}>
            <InfoRow icon="person" label="Faculty" value={[f.faculty_name || f.staff_name, f.staff_designation].filter(Boolean).join(" · ")} />
            <InfoRow icon="business" label="Organizer" value={f.organizer} />
            <InfoRow icon="git-network" label="In collaboration with" value={f.collaborator} />
            <InfoRow icon="location" label="Venue" value={f.venue} />
            <InfoRow icon="book" label="Subject" value={f.subject_name} />
            <InfoRow icon="school" label="Department" value={f.department_name} />
            <InfoRow icon="calendar-outline" label="Academic year" value={f.academic_year} />
          </View>

          {topics.length ? (
            <>
              <SectionTitle>Topics covered</SectionTitle>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {topics.map((tp) => (
                  <Chip key={tp} text={tp} color={t.accent} />
                ))}
              </View>
            </>
          ) : null}

          {f.remarks ? <Text style={{ color: t.muted, marginTop: 14, lineHeight: 20 }}>{f.remarks}</Text> : null}

          <FilesSection files={data.files} title="Certificates & files" />
        </>
      ) : null}
    </ScrollView>
  );
}
