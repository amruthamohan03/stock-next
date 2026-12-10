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
} from "../kit";
import {
  MATERIAL_TYPE,
  fetchMaterial,
  fetchMaterials,
  materialType,
  niceDate,
  useLoad,
  type Material,
} from "../modules";
import type { Nav } from "../nav";
import { t } from "../ui";

const SEMESTERS = ["S1", "S2", "S3", "S4", "S5", "S6"];

/** Lab manuals, notes and question papers — search, filter by type and semester. */
export function MaterialsScreen({ nav }: { nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(fetchMaterials);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [sem, setSem] = useState("");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.rows ?? []).filter(
      (m) =>
        (!type || m.material_type === type) &&
        (!sem || m.semester === sem) &&
        (!q ||
          `${m.title} ${m.subject_name ?? ""} ${m.subject_code ?? ""} ${m.department_name ?? ""}`
            .toLowerCase()
            .includes(q))
    );
  }, [data, search, type, sem]);

  return (
    <FlatList
      data={rows}
      keyExtractor={(m) => String(m.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
      ListHeaderComponent={
        <View>
          <Hero grad="violet" eyebrow="Learning" title="Study Materials" subtitle={`${data?.rows.length ?? 0} materials shared by staff`} />
          <SearchBar value={search} onChange={setSearch} placeholder="Search title, subject or code…" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
            <FilterPill text="All types" on={!type} onPress={() => setType("")} />
            {Object.entries(MATERIAL_TYPE).map(([key, v]) => (
              <FilterPill key={key} text={v.label} on={type === key} onPress={() => setType(type === key ? "" : key)} />
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8, marginBottom: 12 }}>
            <FilterPill text="All semesters" on={!sem} onPress={() => setSem("")} />
            {SEMESTERS.map((s) => (
              <FilterPill key={s} text={s} on={sem === s} onPress={() => setSem(sem === s ? "" : s)} />
            ))}
          </ScrollView>
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={
        data ? <EmptyState icon="book-outline" title="No materials found" text="Try another search or filter." /> : undefined
      }
      renderItem={({ item }) => <MaterialCard m={item} onPress={() => nav.push({ name: "material", id: item.id })} />}
    />
  );
}

function MaterialCard({ m, onPress }: { m: Material; onPress: () => void }) {
  const type = materialType(m.material_type);
  return (
    <ListCard
      lead={<IconTile grad={type.grad} icon={type.icon} />}
      title={m.title}
      subtitle={[m.subject_code, m.subject_name].filter(Boolean).join(" · ") || m.department_name || ""}
      onPress={onPress}
      footer={
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Chip text={type.label} color={t.accent} />
          {m.semester ? <Chip text={m.semester} color="#a78bfa" /> : null}
          {m.scheme ? <Chip text={m.scheme} color="#34d399" /> : null}
          <Chip text={`${m.file_count} ${m.file_count === 1 ? "file" : "files"}`} icon="attach" color={t.muted} />
        </View>
      }
    />
  );
}

/** One material: what it is, who shared it, and its files. */
export function MaterialDetailScreen({ id, nav }: { id: number; nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(() => fetchMaterial(id));
  const m = data?.material;
  const type = materialType(m?.material_type ?? null);

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
    >
      <Hero grad={type.grad} eyebrow={type.label} title={m?.title ?? "Study material"} onBack={nav.pop}>
        {m ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            <HeroStat icon="school" value={m.semester || "—"} label="Semester" />
            <HeroStat icon="calendar" value={m.academic_year || "—"} label="Academic year" />
          </View>
        ) : null}
      </Hero>
      {loading ? <Loading /> : null}
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
      {m && data ? (
        <>
          <View style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.line, padding: 12 }}>
            <InfoRow icon="book" label="Subject" value={[m.subject_code, m.subject_name].filter(Boolean).join(" · ")} />
            <InfoRow icon="business" label="Department" value={m.department_name} />
            <InfoRow icon="layers" label="Scheme" value={m.scheme} />
            <InfoRow icon="time" label="Exam session" value={m.exam_session} />
            <InfoRow icon="bookmark" label="Module" value={m.module_no} />
            <InfoRow icon="person" label="Shared by" value={m.uploader_name} />
            <InfoRow icon="calendar-outline" label="Added" value={niceDate(m.created_at)} />
          </View>
          {m.description ? (
            <Text style={{ color: t.muted, marginTop: 14, lineHeight: 20 }}>{m.description}</Text>
          ) : null}
          <FilesSection files={data.files} />
        </>
      ) : null}
    </ScrollView>
  );
}
