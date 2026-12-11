import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, RefreshControl, Text, View } from "react-native";
import { fetchStockOptions, type Opt } from "../api";
import { Chip, EmptyState, ErrorState, Hero, HeroStat, IconTile, ListCard, SearchBar } from "../kit";
import { niceDate } from "../modules";
import type { Nav } from "../nav";
import { fetchSerials, updateSerial, type SerialUnit } from "../serials";
import { Banner, Button, Field, PickerField, s, t } from "../ui";

const PAGE_SIZE = 25;

/**
 * Every serial-numbered unit, newest receipt first, searchable by serial,
 * item or location. Tapping a unit opens an editor for its serial number and
 * its location — one unit at a time, the rest of its entry untouched.
 */
export default function SerialsScreen({ nav }: { nav: Nav }) {
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<SerialUnit[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [locations, setLocations] = useState<Opt[]>([]);
  const [editing, setEditing] = useState<SerialUnit | null>(null);
  const [flash, setFlash] = useState("");
  /** Drops a page that lands after the search has moved on. */
  const requestId = useRef(0);

  const load = useCallback(async (term: string, nextPage: number) => {
    const id = ++requestId.current;
    const result = await fetchSerials(term, nextPage, PAGE_SIZE);
    if (id !== requestId.current) return;
    setLoading(false);
    setRefreshing(false);
    if (!result.success || !result.data) return setError(result.message);
    const data = result.data;
    setError("");
    setRows((prev) => (nextPage === 1 ? data.rows : [...prev, ...data.rows]));
    setTotal(data.total);
    setPage(data.page);
    setHasMore(data.hasMore);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      load(search, 1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search, load]);

  // The location list for the editor — fetched once.
  useEffect(() => {
    fetchStockOptions().then((r) => {
      if (r.success && r.data) setLocations(r.data.locations);
    });
  }, []);

  const saved = (unit: SerialUnit) => {
    setRows((prev) => prev.map((r) => (r.id === unit.id ? unit : r)));
    setEditing(null);
    setFlash(`${unit.serial_no} updated.`);
  };

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r.id)}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load(search, 1);
            }}
            tintColor={t.accent}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (hasMore && !loading) load(search, page + 1);
        }}
        ListHeaderComponent={
          <View>
            <Hero grad="teal" eyebrow="Stock" title="Serial Numbers" subtitle="Each unit and where it is kept" onBack={nav.pop}>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                <HeroStat icon="barcode" value={String(total)} label={search ? "Matching" : "Units"} />
              </View>
            </Hero>
            <SearchBar value={search} onChange={setSearch} placeholder="Search serial, item or location…" />
            <View style={{ height: 12 }} />
            <Banner tone="success" text={flash} />
            {loading && rows.length === 0 ? <ActivityIndicator color={t.accent} style={{ marginTop: 24 }} /> : null}
            {error && rows.length === 0 ? <ErrorState message={error} onRetry={() => load(search, 1)} /> : null}
          </View>
        }
        ListEmptyComponent={
          !loading && !error ? (
            <EmptyState
              icon="barcode"
              title={search ? "No units match" : "No serial numbers yet"}
              text={search ? "Try another search." : "Record them when you add a receipt."}
            />
          ) : undefined
        }
        ListFooterComponent={hasMore ? <ActivityIndicator color={t.faint} style={{ marginVertical: 16 }} /> : undefined}
        renderItem={({ item }) => (
          <ListCard
            lead={<IconTile grad="teal" icon="barcode" size={40} />}
            title={item.serial_no}
            subtitle={`${item.item_name ?? "Item"} · received ${niceDate(item.transaction_date)}`}
            onPress={() => {
              setFlash("");
              setEditing(item);
            }}
            footer={
              <View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Chip icon="location" text={item.location ?? item.book_location ?? "No location"} color={t.accent} />
                </View>
                {item.description ? (
                  <Text style={{ color: t.muted, fontSize: 12, marginTop: 8 }} numberOfLines={3}>
                    {item.description}
                  </Text>
                ) : null}
              </View>
            }
          />
        )}
      />
      {editing ? (
        <UnitEditor
          unit={editing}
          locations={locations}
          onCancel={() => setEditing(null)}
          onSaved={saved}
          onEditEntry={() => {
            setEditing(null);
            nav.push({ name: "edit", id: editing.stock_transaction_id });
          }}
        />
      ) : null}
    </View>
  );
}

/** Serial number and location of one unit. */
function UnitEditor({
  unit,
  locations,
  onCancel,
  onSaved,
  onEditEntry,
}: {
  unit: SerialUnit;
  locations: Opt[];
  onCancel: () => void;
  onSaved: (unit: SerialUnit) => void;
  /** Open the whole stock entry this unit came in on. */
  onEditEntry: () => void;
}) {
  const [serial, setSerial] = useState(unit.serial_no);
  const [location, setLocation] = useState(unit.location_id ? String(unit.location_id) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setError("");
    if (!serial.trim()) return setError("Enter a serial number.");
    if (!location) return setError("Choose a location.");
    setSaving(true);
    const result = await updateSerial(unit.id, serial.trim(), location);
    setSaving(false);
    if (!result.success) return setError(result.message);
    onSaved({
      ...unit,
      serial_no: serial.trim(),
      location_id: Number(location),
      location: locations.find((l) => String(l.id) === location)?.name ?? unit.location,
    });
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onCancel}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#0008" }}
      >
        <View style={{ backgroundColor: t.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 28 }}>
          <Text style={s.sheetTitle}>Edit unit</Text>
          <Text style={[s.hint, { marginBottom: unit.description ? 4 : 12 }]}>
            {unit.item_name ?? "Item"} · received {niceDate(unit.transaction_date)}
          </Text>
          {unit.description ? (
            <Text style={[s.hint, { marginBottom: 12 }]} numberOfLines={4}>
              {unit.description}
            </Text>
          ) : null}
          <Banner tone="error" text={error} />
          <Field label="Serial number" value={serial} onChangeText={setSerial} autoCapitalize="characters" />
          <PickerField
            label="Location"
            value={location}
            choices={locations.map((l) => ({ value: String(l.id), label: l.name }))}
            onChange={setLocation}
            placeholder={locations.length ? "Choose a location" : "Loading locations…"}
          />
          <Button title="Save" onPress={save} loading={saving} />
          <Button title="Edit whole entry" variant="soft" onPress={onEditEntry} />
          <Button title="Cancel" variant="soft" onPress={onCancel} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
