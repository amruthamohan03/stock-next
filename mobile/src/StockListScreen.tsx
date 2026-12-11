import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { fetchStock, type StockRow } from "./api";
import { TxnCard } from "./screens/ReportScreens";
import { Banner, Fab, ScreenHeader, s, t } from "./ui";

const PAGE_SIZE = 20;

/**
 * The stock ledger.
 *
 * Search and paging are the server's job here (`GET /api/stock`) — the web
 * page hands a block of rows to DataTable and filters in the browser, which a
 * phone on a slow LAN can't afford.
 */
export default function StockListScreen({
  onBack,
  onAdd,
  onOpen,
  onSignOut,
  onSync,
  waiting = 0,
  userName,
}: {
  /** Set when opened from the Stock dashboard rather than as a tab. */
  onBack?: () => void;
  onAdd: () => void;
  /** Opens an entry to edit it. */
  onOpen?: (id: number) => void;
  onSignOut: () => void;
  /** Only offered when the Google Sheet relay is set up. */
  onSync?: () => void;
  /** Entries still sitting in the phone's outbox. */
  waiting?: number;
  userName: string;
}) {
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<StockRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  /** Guards against a second page landing after the search has moved on. */
  const requestId = useRef(0);

  const load = useCallback(async (term: string, nextPage: number) => {
    const id = ++requestId.current;
    const result = await fetchStock(term, nextPage, PAGE_SIZE);
    if (id !== requestId.current) return;

    if (!result.success || !result.data) {
      setError(result.message);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const data = result.data;
    setError("");
    setRows((prev) => (nextPage === 1 ? data.rows : [...prev, ...data.rows]));
    setTotal(data.total);
    setPage(data.page);
    setHasMore(data.hasMore);
    setLoading(false);
    setRefreshing(false);
  }, []);

  // Debounced search — one request per pause, not per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      load(search, 1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search, load]);

  const refresh = () => {
    setRefreshing(true);
    load(search, 1);
  };

  return (
    <View style={[s.screen, { padding: 0 }]}>
      <View style={{ padding: 16, paddingBottom: 8 }}>
        <ScreenHeader
          title="Stock Ledger"
          subtitle={`${userName} · ${total} ${total === 1 ? "entry" : "entries"}`}
          actions={[
            ...(onSync ? [{ label: "Sync", onPress: onSync, badge: waiting }] : []),
            onBack ? { label: "‹ Back", onPress: onBack } : { label: "Sign out", onPress: onSignOut },
          ]}
        />

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search item, location or remarks…"
          placeholderTextColor={t.faint}
          autoCorrect={false}
          style={s.input}
        />
      </View>

      {error ? (
        <View style={{ paddingHorizontal: 16 }}>
          <Banner tone="error" text={error} />
        </View>
      ) : null}

      {loading && rows.length === 0 ? (
        <ActivityIndicator color={t.accent} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => String(r.id)}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.accent} />
          }
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (hasMore && !loading) load(search, page + 1);
          }}
          ListEmptyComponent={
            <Text style={s.empty}>
              {search ? "No entries match that search." : "No stock entries yet."}
            </Text>
          }
          ListFooterComponent={
            hasMore ? <ActivityIndicator color={t.faint} style={{ marginVertical: 16 }} /> : undefined
          }
          renderItem={({ item }) => <TxnCard row={item} onPress={onOpen ? () => onOpen(item.id) : undefined} />}
        />
      )}

      <Fab label="+ New entry" onPress={onAdd} />
    </View>
  );
}
