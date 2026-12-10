import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, TextInput, View } from "react-native";
import { ago, flushOutbox, loadSnapshot, type Snapshot } from "./relay";
import { Banner, Fab, ScreenHeader, s, t } from "./ui";

/**
 * Stock levels from the Google Sheet — the list screen while the office PC is
 * out of reach.
 *
 * The ledger itself lives in PostgreSQL, so remotely the phone shows the
 * current balance of every item at every location instead, as last published
 * by the PC's sync worker. The header says how old that picture is.
 */
/** Every refresh is also a chance to send anything still waiting. */
async function fetchLevels() {
  await flushOutbox();
  return loadSnapshot();
}

export default function StockLevelsScreen({
  userName,
  waiting,
  onAdd,
  onSync,
  onSignOut,
  onRetryServer,
}: {
  userName: string;
  waiting: number;
  onAdd: () => void;
  onSync: () => void;
  onSignOut: () => void;
  onRetryServer: () => void;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");

  const apply = useCallback((result: Awaited<ReturnType<typeof fetchLevels>>) => {
    setSnapshot(result.snapshot);
    setNotice(result.cached && result.message ? `${result.message} Showing the copy saved on this phone.` : "");
    setLoading(false);
    setRefreshing(false);
  }, []);

  const load = useCallback(() => fetchLevels().then(apply), [apply]);

  useEffect(() => {
    fetchLevels().then(apply);
  }, [apply]);

  const rows = useMemo(() => {
    const all = snapshot?.stock ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((r) => `${r.item} ${r.location} ${r.group}`.toLowerCase().includes(q));
  }, [snapshot, search]);

  return (
    <View style={[s.screen, { padding: 0 }]}>
      <View style={{ padding: 16, paddingBottom: 8 }}>
        <ScreenHeader
          title="Stock Levels"
          subtitle={`${userName} · synced ${ago(snapshot?.syncedAt ?? "")}`}
          actions={[
            { label: "Sync", onPress: onSync, badge: waiting },
            { label: "Sign out", onPress: onSignOut },
          ]}
        />
        <Banner
          tone="info"
          text="Office server out of reach — working through the Google Sheet."
        />
        <Text onPress={onRetryServer} style={{ color: t.accent, fontWeight: "600", marginTop: -6, marginBottom: 10 }}>
          Try the office server again
        </Text>
        <Banner tone="error" text={notice} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search item, location or group…"
          placeholderTextColor={t.faint}
          autoCorrect={false}
          style={s.input}
        />
      </View>

      {loading ? (
        <ActivityIndicator color={t.accent} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={t.accent}
            />
          }
          ListEmptyComponent={
            <Text style={s.empty}>
              {search ? "Nothing matches that search." : "No stock levels in the Sheet yet. Has the office PC synced?"}
            </Text>
          }
          renderItem={({ item }) => (
            <View style={[s.card, { marginBottom: 10, flexDirection: "row", alignItems: "center" }]}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ color: t.fg, fontWeight: "700", fontSize: 15 }}>{item.item}</Text>
                <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>
                  {item.location}
                  {item.group ? ` · ${item.group}` : ""}
                </Text>
              </View>
              <Text
                style={{
                  color: item.balance > 0 ? t.success : t.danger,
                  fontWeight: "800",
                  fontSize: 18,
                }}
              >
                {item.balance}
              </Text>
            </View>
          )}
        />
      )}

      <Fab label="+ New entry" onPress={onAdd} />
    </View>
  );
}
