import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { openAttachment } from "../files";
import { Avatar, EmptyState, ErrorState, Gradient, Hero, Loading, SearchBar } from "../kit";
import {
  chatTime,
  fetchContacts,
  fetchThread,
  sendMessage,
  useLoad,
  type ChatFile,
  type ChatMessage,
} from "../modules";
import type { Nav } from "../nav";
import { Banner, t } from "../ui";

/** How often an open conversation checks for new messages. */
const POLL_MS = 4000;

/** Everyone this user can chat with, most recent conversation first. */
export function ChatListScreen({ nav }: { nav: Nav }) {
  const { data, error, refreshing, reload, loading } = useLoad(fetchContacts);
  const [search, setSearch] = useState("");

  // Keep unread counts fresh while the list is open.
  useEffect(() => {
    const timer = setInterval(reload, 15_000);
    return () => clearInterval(timer);
  }, [reload]);

  const contacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.contacts ?? []).filter((c) => !q || `${c.full_name} ${c.role_name ?? ""}`.toLowerCase().includes(q));
  }, [data, search]);

  const online = (data?.contacts ?? []).filter((c) => c.online).length;

  return (
    <FlatList
      data={contacts}
      keyExtractor={(c) => String(c.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} />}
      ListHeaderComponent={
        <View>
          <Hero
            grad="green"
            eyebrow="Messages"
            title="Chat"
            subtitle={data ? `${online} online · ${data.unread} unread` : "Talk to colleagues"}
          />
          <SearchBar value={search} onChange={setSearch} placeholder="Search people…" />
          <View style={{ height: 12 }} />
          {loading ? <Loading /> : null}
          {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        </View>
      }
      ListEmptyComponent={data ? <EmptyState icon="chatbubbles-outline" title="No one to chat with yet" /> : undefined}
      renderItem={({ item: c }) => (
        <Pressable
          onPress={() => nav.push({ name: "thread", id: c.id, title: c.full_name, online: c.online })}
          style={({ pressed }) => [
            {
              flexDirection: "row",
              alignItems: "center",
              padding: 12,
              borderRadius: 16,
              marginBottom: 8,
              backgroundColor: c.unread ? t.accentSoft : t.card,
              borderWidth: 1,
              borderColor: c.unread ? `${t.accent}55` : t.line,
            },
            pressed && { opacity: 0.75 },
          ]}
        >
          <Avatar name={c.full_name} size={46} online={c.online} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={{ color: t.fg, fontWeight: "700", fontSize: 15, flex: 1 }} numberOfLines={1}>
                {c.full_name}
              </Text>
              <Text style={{ color: c.unread ? t.accent : t.faint, fontSize: 11 }}>{chatTime(c.last_at)}</Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
              <Text style={{ color: c.unread ? t.fg : t.muted, fontSize: 13, flex: 1 }} numberOfLines={1}>
                {c.last_body ? `${c.last_mine ? "You: " : ""}${c.last_body}` : c.role_name ?? "Say hello 👋"}
              </Text>
              {c.unread ? (
                <View
                  style={{
                    backgroundColor: t.accentDeep,
                    borderRadius: 999,
                    minWidth: 22,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    alignItems: "center",
                    marginLeft: 8,
                  }}
                >
                  <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>{c.unread}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </Pressable>
      )}
    />
  );
}

/** One conversation. Opening it marks the other person's messages read. */
export function ChatThreadScreen({
  id,
  title,
  online,
  me,
  nav,
}: {
  id: number;
  title: string;
  online: boolean;
  me: number;
  nav: Nav;
}) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [fileBusy, setFileBusy] = useState<number | null>(null);
  const list = useRef<FlatList<ChatMessage>>(null);

  const apply = useCallback((r: Awaited<ReturnType<typeof fetchThread>>) => {
    if (r.success && r.data) {
      setMessages(r.data.messages);
      setError("");
    } else {
      setError(r.message);
    }
  }, []);

  useEffect(() => {
    fetchThread(id).then(apply);
    const timer = setInterval(() => fetchThread(id).then(apply), POLL_MS);
    return () => clearInterval(timer);
  }, [id, apply]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    const result = await sendMessage(id, body);
    setSending(false);
    if (!result.success) {
      setError(result.message);
      return;
    }
    setText("");
    apply(await fetchThread(id));
  };

  const openFile = async (f: ChatFile) => {
    setFileBusy(f.id);
    const result = await openAttachment(f.id, f.name, f.type);
    setFileBusy(null);
    if (!result.ok) setError(result.message);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Gradient name="green" style={{ paddingHorizontal: 14, paddingVertical: 12, flexDirection: "row", alignItems: "center" }}>
        <Pressable onPress={nav.pop} hitSlop={12} style={{ marginRight: 10 }}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </Pressable>
        <Avatar name={title} size={38} online={online} />
        <View style={{ marginLeft: 10, flex: 1 }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }} numberOfLines={1}>
            {title}
          </Text>
          <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 11 }}>{online ? "Online" : "Offline"}</Text>
        </View>
      </Gradient>

      <View style={{ paddingHorizontal: 12, paddingTop: error ? 10 : 0 }}>
        <Banner tone="error" text={error} />
      </View>

      {messages === null ? (
        error ? <ErrorState message={error} onRetry={() => fetchThread(id).then(apply)} /> : <Loading />
      ) : (
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 12, flexGrow: 1 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<EmptyState icon="chatbubble-ellipses-outline" title="No messages yet" text={`Start the conversation with ${title}.`} />}
          renderItem={({ item: m }) => <Bubble m={m} mine={m.sender_id === me} busy={fileBusy} onFile={openFile} />}
        />
      )}

      <View style={{ flexDirection: "row", alignItems: "flex-end", padding: 10, borderTopWidth: 1, borderTopColor: t.line, backgroundColor: t.card }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Type a message…"
          placeholderTextColor={t.faint}
          multiline
          maxLength={2000}
          style={{
            flex: 1,
            color: t.fg,
            backgroundColor: t.elevated,
            borderRadius: 20,
            paddingHorizontal: 14,
            paddingVertical: 10,
            maxHeight: 120,
            fontSize: 15,
          }}
        />
        <Pressable
          onPress={send}
          disabled={!text.trim() || sending}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            marginLeft: 8,
            backgroundColor: text.trim() ? t.accentDeep : t.elevated,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {sending ? <ActivityIndicator color="#fff" /> : <Ionicons name="send" size={19} color="#fff" />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({
  m,
  mine,
  busy,
  onFile,
}: {
  m: ChatMessage;
  mine: boolean;
  busy: number | null;
  onFile: (f: ChatFile) => void;
}) {
  return (
    <View style={{ alignItems: mine ? "flex-end" : "flex-start", marginBottom: 8 }}>
      <View
        style={{
          maxWidth: "82%",
          backgroundColor: mine ? t.accentDeep : t.card,
          borderWidth: mine ? 0 : 1,
          borderColor: t.line,
          borderRadius: 18,
          borderBottomRightRadius: mine ? 4 : 18,
          borderBottomLeftRadius: mine ? 18 : 4,
          paddingHorizontal: 12,
          paddingVertical: 8,
        }}
      >
        {m.body ? <Text style={{ color: mine ? "#fff" : t.fg, fontSize: 15, lineHeight: 20 }}>{m.body}</Text> : null}
        {m.files.map((f) => (
          <Pressable
            key={f.id}
            onPress={() => onFile(f)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: mine ? "rgba(255,255,255,0.18)" : t.elevated,
              borderRadius: 10,
              padding: 8,
              marginTop: 6,
            }}
          >
            {busy === f.id ? (
              <ActivityIndicator size="small" color={mine ? "#fff" : t.accent} />
            ) : (
              <Ionicons name="document-attach" size={18} color={mine ? "#fff" : t.accent} />
            )}
            <Text style={{ color: mine ? "#fff" : t.fg, marginLeft: 8, flexShrink: 1 }} numberOfLines={1}>
              {f.name}
            </Text>
          </Pressable>
        ))}
        <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", marginTop: 3 }}>
          <Text style={{ color: mine ? "rgba(255,255,255,0.75)" : t.faint, fontSize: 10 }}>{chatTime(m.created_at)}</Text>
          {mine ? (
            <Ionicons name={m.read ? "checkmark-done" : "checkmark"} size={13} color={m.read ? "#a5f3fc" : "rgba(255,255,255,0.75)"} style={{ marginLeft: 4 }} />
          ) : null}
        </View>
      </View>
    </View>
  );
}
