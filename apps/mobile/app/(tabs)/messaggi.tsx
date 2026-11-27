import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import { useFocusEffect } from "expo-router";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "../../components/Logo";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../../components/WorkoutUi";
import { useAuth } from "../../lib/auth";
import {
  PAGE_SIZE,
  listMessages,
  markConversationRead,
  openCoachConversation,
  sendMessage,
  type ChatMessage,
  type Conversation
} from "../../lib/messages-sync";

interface Local extends ChatMessage {
  status?: "sending" | "error";
}

type Row = { type: "msg"; msg: Local; last: boolean } | { type: "day"; id: string; label: string };

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (dayKey(iso) === dayKey(now.toISOString())) return "Oggi";
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(iso) === dayKey(y.toISOString())) return "Ieri";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

export default function MessagesScreen() {
  const { session } = useAuth();
  const me = session?.user.id ?? "";
  const [chat, setChat] = useState<{ conversation: Conversation; coachName: string } | null>(null);
  const [noCoach, setNoCoach] = useState(false);
  const [messages, setMessages] = useState<Local[] | null>(null);
  const [pending, setPending] = useState<Local[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [hasMore, setHasMore] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const convId = useRef<string | null>(null);

  const init = useCallback(async () => {
    setError(null);
    try {
      const opened = await openCoachConversation(me);
      if (!opened) {
        setNoCoach(true);
        setMessages([]);
        return;
      }
      convId.current = opened.conversation.id;
      setChat(opened);
      const first = await listMessages(opened.conversation.id);
      setMessages(first);
      setHasMore(first.length >= PAGE_SIZE);
      markConversationRead(opened.conversation.id).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore di caricamento.");
    }
  }, [me]);

  useEffect(() => {
    if (me) init();
  }, [me, init]);

  const poll = useCallback(async () => {
    const id = convId.current;
    if (!id) return;
    try {
      const latest = await listMessages(id);
      setMessages((cur) => {
        if (!cur) return latest;
        const map = new Map(cur.map((m) => [m.id, m]));
        for (const m of latest) map.set(m.id, m);
        return [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      });
      if (latest.some((m) => m.senderId !== me && !m.readAt)) markConversationRead(id).catch(() => {});
    } catch {
      /* il prossimo giro riprova */
    }
  }, [me]);

  // Aggiorna ogni 5 secondi finché la tab è visibile.
  useFocusEffect(
    useCallback(() => {
      poll();
      const t = setInterval(poll, 5000);
      return () => clearInterval(t);
    }, [poll])
  );

  async function loadOlder() {
    const id = convId.current;
    if (!id || !messages || !hasMore || loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const older = await listMessages(id, messages[messages.length - 1].createdAt);
      setHasMore(older.length >= PAGE_SIZE);
      setMessages((cur) => {
        const seen = new Set((cur ?? []).map((m) => m.id));
        return [...(cur ?? []), ...older.filter((m) => !seen.has(m.id))];
      });
    } catch {
      /* si riprova alla prossima scrittura */
    }
    setLoadingOlder(false);
  }

  async function deliver(local: Local) {
    const id = convId.current;
    if (!id) return;
    setPending((cur) => cur.map((m) => (m.id === local.id ? { ...m, status: "sending" } : m)));
    try {
      const saved = await sendMessage(id, me, local.body);
      setPending((cur) => cur.filter((m) => m.id !== local.id));
      setMessages((cur) =>
        [saved, ...(cur ?? []).filter((m) => m.id !== saved.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      );
    } catch {
      setPending((cur) => cur.map((m) => (m.id === local.id ? { ...m, status: "error" } : m)));
    }
  }

  function send() {
    const body = text.trim();
    if (!body) return;
    setText("");
    const local: Local = {
      id: `tmp-${Date.now()}`,
      body,
      senderId: me,
      readAt: null,
      createdAt: new Date().toISOString(),
      status: "sending"
    };
    setPending((cur) => [local, ...cur]);
    deliver(local);
  }

  const rows = useMemo<Row[]>(() => {
    const all = [...pending, ...(messages ?? [])];
    const lastOwn = all.find((m) => m.senderId === me && !m.status);
    const lastReadOwn = lastOwn?.readAt ? lastOwn.id : undefined;
    const out: Row[] = [];
    all.forEach((m, i) => {
      out.push({ type: "msg", msg: m, last: m.id === lastReadOwn });
      const next = all[i + 1];
      if (!next || dayKey(next.createdAt) !== dayKey(m.createdAt)) {
        out.push({ type: "day", id: `day-${dayKey(m.createdAt)}`, label: dayLabel(m.createdAt) });
      }
    });
    return out;
  }, [messages, pending, me]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Messaggi</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {chat ? chat.coachName : "Chat con il tuo coach"}
          </Text>
        </View>
        <Logo variant="mark" width={52} />
      </View>

      {error ? (
        <ErrorBlock message={`Impossibile caricare i messaggi. ${error}`} onRetry={init} />
      ) : messages === null ? (
        <LoadingBlock />
      ) : noCoach ? (
        <EmptyBlock text="Non hai ancora un coach collegato." />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {rows.length === 0 ? (
            <View style={{ flex: 1 }}>
              <EmptyBlock text="Nessun messaggio. Scrivi al tuo coach." />
            </View>
          ) : (
            <FlatList
              style={{ flex: 1 }}
              inverted
              data={rows}
              keyExtractor={(r) => (r.type === "msg" ? r.msg.id : r.id)}
              contentContainerStyle={styles.list}
              onEndReached={loadOlder}
              onEndReachedThreshold={0.4}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                if (item.type === "day") return <Text style={styles.day}>{item.label}</Text>;
                const m = item.msg;
                const mine = m.senderId === me;
                return (
                  <View style={[styles.rowWrap, mine ? styles.rowMine : styles.rowTheirs]}>
                    <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, m.status === "sending" && { opacity: 0.6 }]}>
                      <Text style={[styles.body, mine && styles.bodyMine]}>{m.body}</Text>
                      <Text style={[styles.time, mine && styles.timeMine]}>{timeLabel(m.createdAt)}</Text>
                    </View>
                    {m.status === "error" ? (
                      <TouchableOpacity onPress={() => deliver(m)}>
                        <Text style={styles.failed}>Invio non riuscito. Tocca per riprovare.</Text>
                      </TouchableOpacity>
                    ) : item.last ? (
                      <Text style={styles.read}>Letto</Text>
                    ) : null}
                  </View>
                );
              }}
              ListFooterComponent={loadingOlder ? <LoadingBlock /> : null}
            />
          )}

          <View style={styles.composer}>
            <TextInput
              style={styles.input}
              placeholder="Scrivi un messaggio"
              placeholderTextColor={colors.textMuted}
              value={text}
              onChangeText={setText}
              multiline
            />
            <TouchableOpacity
              style={[styles.send, !text.trim() && { opacity: 0.4 }]}
              onPress={send}
              disabled={!text.trim()}
              accessibilityLabel="Invia"
            >
              <Ionicons name="arrow-up" size={20} color={colors.onPrimary} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  title: { color: colors.text, fontSize: 28, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  list: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  day: { color: colors.textMuted, fontSize: 12, fontWeight: "700", textAlign: "center", marginVertical: spacing.md },
  rowWrap: { marginVertical: 3 },
  rowMine: { alignItems: "flex-end" },
  rowTheirs: { alignItems: "flex-start" },
  bubble: { maxWidth: "82%", borderRadius: radii.md, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: colors.surfaceRaised, borderBottomLeftRadius: 4 },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  bodyMine: { color: colors.onPrimary },
  time: { color: colors.textMuted, fontSize: 10, marginTop: 3, alignSelf: "flex-end" },
  timeMine: { color: "rgba(255,255,255,0.75)" },
  read: { color: colors.textMuted, fontSize: 11, marginTop: 3 },
  failed: { color: colors.danger, fontSize: 12, marginTop: 3 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    padding: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 21,
    backgroundColor: colors.background,
    color: colors.text,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15
  },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" }
});
