import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import {
  ago,
  fetchSubmissions,
  flushOutbox,
  readOutbox,
  type OutboxEntry,
  type Submission,
} from "./relay";
import { Banner, Button, Pill, formatDate, s, t } from "./ui";

const STATUS_TONE: Record<string, string> = {
  APPLIED: t.success,
  ERROR: t.danger,
  PENDING: t.warning,
};

const STATUS_LABEL: Record<string, string> = {
  APPLIED: "Saved",
  ERROR: "Rejected",
  PENDING: "Waiting for PC",
};

/**
 * What happened to everything sent through the Google Sheet.
 *
 * Two lists: entries still on this phone (no connection yet), and the latest
 * entries in the Sheet with what the office PC made of them — saved to the
 * ledger, still waiting, or rejected with the reason.
 */
const fetchState = () => Promise.all([readOutbox(), fetchSubmissions()]);

export default function SyncScreen({
  onBack,
  onChanged,
}: {
  onBack: () => void;
  /** Called after a send so the caller can refresh its outbox count. */
  onChanged: () => void;
}) {
  const [outbox, setOutbox] = useState<OutboxEntry[]>([]);
  const [rows, setRows] = useState<Submission[]>([]);
  const [message, setMessage] = useState<{ tone: "error" | "success" | "info"; text: string }>({
    tone: "info",
    text: "",
  });
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const apply = useCallback(([local, remote]: Awaited<ReturnType<typeof fetchState>>) => {
    setOutbox(local);
    if (remote.success) setRows(remote.data?.rows ?? []);
    else setMessage({ tone: "error", text: remote.message });
    setLoading(false);
    setRefreshing(false);
  }, []);

  const load = useCallback(() => fetchState().then(apply), [apply]);

  useEffect(() => {
    fetchState().then(apply);
  }, [apply]);

  const sendNow = async () => {
    setSending(true);
    const result = await flushOutbox();
    setSending(false);
    setMessage(
      result.success
        ? { tone: "success", text: result.sent ? `${result.sent} sent to the Google Sheet.` : "Nothing waiting." }
        : { tone: "error", text: result.message }
    );
    onChanged();
    load();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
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
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 16 }}>
          <Pressable onPress={onBack} hitSlop={10}>
            <Text style={{ color: t.muted, fontSize: 16 }}>‹ Back</Text>
          </Pressable>
          <Text style={{ color: t.fg, fontSize: 20, fontWeight: "800", marginLeft: 12 }}>
            Google Sheet sync
          </Text>
        </View>

        <Banner tone={message.tone} text={message.text} />

        <Text style={s.label}>On this phone, not sent yet</Text>
        {outbox.length ? (
          <>
            {outbox.map((e) => (
              <Line
                key={e.uuid}
                title={e.item || "Item"}
                detail={`${e.type} ${e.qty} · ${formatDate(e.date)} · added ${ago(e.created_at)}`}
                status={{ text: "On phone", color: t.muted }}
              />
            ))}
            <Button title="Send now" onPress={sendNow} loading={sending} />
          </>
        ) : (
          <Text style={[s.hint, { marginBottom: 8 }]}>Nothing waiting — everything has reached the Sheet.</Text>
        )}

        <Text style={[s.label, { marginTop: 20 }]}>Sent through the Sheet</Text>
        {loading ? (
          <ActivityIndicator color={t.accent} style={{ marginTop: 20 }} />
        ) : rows.length ? (
          rows.map((r) => (
            <Line
              key={r.uuid}
              title={r.item || "Item"}
              detail={`${r.type} ${r.qty} · ${formatDate(r.date)} · sent ${ago(r.submitted_at)}`}
              status={{
                text: STATUS_LABEL[r.status] ?? r.status,
                color: STATUS_TONE[r.status] ?? t.muted,
              }}
              note={r.status === "ERROR" ? r.message : r.transaction_id ? `Ledger entry #${r.transaction_id}` : ""}
            />
          ))
        ) : (
          <Text style={s.hint}>Nothing sent through the Sheet yet.</Text>
        )}

        <Text style={[s.hint, { marginTop: 16 }]}>
          Entries sent through the Sheet are checked and saved by the office PC each time it syncs
          (about once a minute while it is on). A rejected entry is not saved — enter it again with
          the problem fixed.
        </Text>
      </ScrollView>
    </View>
  );
}

function Line({
  title,
  detail,
  status,
  note,
}: {
  title: string;
  detail: string;
  status: { text: string; color: string };
  note?: string;
}) {
  return (
    <View style={[s.card, { marginBottom: 10 }]}>
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={{ color: t.fg, fontWeight: "700" }}>{title}</Text>
          <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>{detail}</Text>
        </View>
        <Pill text={status.text} color={status.color} />
      </View>
      {note ? (
        <Text style={{ color: status.color === t.danger ? t.danger : t.faint, fontSize: 12, marginTop: 8 }}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}
