import { useCallback, useEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import { blockLetter, type AthleteWorkoutBlock } from "@vsc-training/shared";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ExerciseHistorySheet } from "../../components/ExerciseHistorySheet";
import { MediaTile, MediaViewer, PendingTiles, usePendingFiles } from "../../components/MediaParts";
import { ErrorBlock, LoadingBlock } from "../../components/WorkoutUi";
import { useAuth } from "../../lib/auth";
import { listComments, postComment, signedUrls, type Attachment } from "../../lib/comments-sync";
import { getWorkout, saveBlockResult } from "../../lib/workouts-sync";

function msg(e: unknown) {
  return e instanceof Error ? e.message : "Errore sconosciuto.";
}

export default function BlockScreen() {
  const { blockId, workoutId } = useLocalSearchParams<{ blockId: string; workoutId: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { session } = useAuth();
  const me = session?.user.id ?? "";

  const [block, setBlock] = useState<AthleteWorkoutBlock | null>(null);
  const [letter, setLetter] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [completed, setCompleted] = useState(false);
  const [saved, setSaved] = useState<Attachment[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [viewer, setViewer] = useState<{ kind: "image" | "video"; url: string } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const files = usePendingFiles();
  const skipGuard = useRef(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const w = await getWorkout(workoutId);
      const idx = w ? w.blocks.findIndex((b) => b.id === blockId) : -1;
      if (!w || idx < 0) {
        setLoadError("Blocco non trovato.");
      } else {
        const b = w.blocks[idx];
        setBlock(b);
        setLetter(blockLetter(idx));
        setText(b.result);
        setCompleted(b.completed);
      }
      try {
        const list = await listComments(workoutId, blockId);
        const atts = list.flatMap((c) => c.attachments);
        setSaved(atts);
        if (atts.length > 0) setUrls(await signedUrls(atts.map((a) => a.storagePath)));
      } catch {
        // i file già salvati sono secondari
      }
    } catch (e) {
      setLoadError(msg(e));
    }
    setLoading(false);
  }, [workoutId, blockId]);

  useEffect(() => {
    load();
  }, [load]);

  const dirty = !!block && (text !== block.result || completed !== block.completed || files.pending.length > 0);

  useEffect(() => {
    const unsub = navigation.addListener("beforeRemove", (e) => {
      if (skipGuard.current || !dirty || busy) return;
      e.preventDefault();
      Alert.alert("Uscire senza salvare?", "Le modifiche a questo blocco andranno perse.", [
        { text: "Resta", style: "cancel" },
        { text: "Esci", style: "destructive", onPress: () => navigation.dispatch(e.data.action) }
      ]);
    });
    return unsub;
  }, [navigation, dirty, busy]);

  async function submit() {
    if (!block || busy) return;
    setError(null);
    setBusy("Salvataggio…");
    try {
      await saveBlockResult(block.id, text.trim(), completed);
    } catch (e) {
      setError(`Salvataggio non riuscito. ${msg(e)}`);
      setBusy(null);
      return;
    }
    if (files.pending.length > 0) {
      try {
        setBusy(`Caricamento 1 di ${files.pending.length}…`);
        await postComment(me, workoutId, "", files.pending, (d, t) => setBusy(`Caricamento ${d} di ${t}…`), block.id);
      } catch (e) {
        // il risultato è già salvato: evita di perderlo se si riprova
        setBlock({ ...block, result: text.trim(), completed });
        setText(text.trim());
        setError(`Risultato salvato, ma l'invio dei file non è riuscito. ${msg(e)} Riprova.`);
        setBusy(null);
        return;
      }
    }
    skipGuard.current = true;
    setBusy(null);
    router.back();
  }

  const title = block?.title || "Blocco";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.topbar}>
        <TouchableOpacity style={styles.back} onPress={() => router.back()} accessibilityLabel="Indietro">
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>
          {block ? title : "Blocco"}
        </Text>
        <View style={styles.back} />
      </View>

      {loading ? (
        <LoadingBlock />
      ) : loadError || !block ? (
        <ErrorBlock message={loadError ?? "Blocco non trovato."} onRetry={load} />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <View style={styles.card}>
              <Text style={styles.label}>Istruzioni</Text>
              <Text style={block.instructions ? styles.text : styles.muted}>
                {block.instructions || "Nessuna istruzione per questo blocco."}
              </Text>
              {block.videoUrl ? (
                <TouchableOpacity style={styles.inline} onPress={() => Linking.openURL(block.videoUrl as string)}>
                  <Ionicons name="play-circle-outline" size={17} color={colors.primary} />
                  <Text style={styles.linkText}>Video</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity style={styles.historyRow} onPress={() => setHistoryOpen(true)}>
              <Ionicons name="time-outline" size={16} color={colors.primaryBright} />
              <Text style={styles.historyText}>Storico esercizio</Text>
            </TouchableOpacity>

            <Text style={[styles.label, { marginTop: spacing.lg }]}>Il tuo risultato</Text>
            <TextInput
              style={styles.input}
              placeholder={`Aggiungi risultati per ${letter}`}
              placeholderTextColor={colors.textMuted}
              value={text}
              onChangeText={setText}
              multiline
              textAlignVertical="top"
              editable={!busy}
            />

            <TouchableOpacity style={styles.inline} onPress={files.fromLibrary} disabled={!!busy}>
              <Ionicons name="camera-outline" size={20} color={colors.primaryBright} />
              <Text style={styles.linkText}>Aggiungi foto o video</Text>
            </TouchableOpacity>
            {Platform.OS !== "web" ? (
              <TouchableOpacity style={styles.inline} onPress={files.fromCamera} disabled={!!busy}>
                <Ionicons name="videocam-outline" size={20} color={colors.primaryBright} />
                <Text style={styles.linkText}>Scatta o registra ora</Text>
              </TouchableOpacity>
            ) : null}
            <PendingTiles files={files.pending} onRemove={files.remove} />
            {saved.length > 0 ? (
              <>
                <Text style={styles.sub}>Già caricati</Text>
                <View style={styles.grid}>
                  {saved.map((a) => (
                    <MediaTile key={a.id} a={a} url={urls[a.storagePath]} onOpen={(url) => setViewer({ kind: a.kind, url })} />
                  ))}
                </View>
              </>
            ) : null}
            <Text style={styles.hint}>Foto e video brevi (max 60 secondi, 50 MB).</Text>

            <View style={styles.doneRow}>
              <Text style={styles.doneLabel}>Segna come fatto</Text>
              <TouchableOpacity
                onPress={() => setCompleted((c) => !c)}
                style={[styles.check, completed && styles.checkDone]}
                accessibilityLabel={completed ? "Segna come non fatto" : "Segna come fatto"}
              >
                <Ionicons name="checkmark" size={17} color={completed ? colors.background : colors.textMuted} />
              </TouchableOpacity>
            </View>

            {files.error ? <Text style={styles.error}>{files.error}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={[styles.primary, !!busy && { opacity: 0.6 }]} onPress={submit} disabled={!!busy}>
              <Text style={styles.primaryText}>{busy ?? `Aggiungi risultati per ${letter}`}</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      <MediaViewer viewer={viewer} onClose={() => setViewer(null)} />
      <ExerciseHistorySheet
        visible={historyOpen}
        initialQuery={block?.title ?? ""}
        excludeBlockId={blockId}
        onClose={() => setHistoryOpen(false)}
        onOpenWorkout={(id) => router.push(`/workout/${id}`)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  topTitle: { flex: 1, textAlign: "center", color: colors.text, fontSize: 16, fontWeight: "800" },
  scroll: { padding: spacing.md, paddingBottom: spacing.xl },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.lg
  },
  label: { color: colors.text, fontSize: 15, fontWeight: "800" },
  text: { color: colors.text, fontSize: 16, lineHeight: 24, marginTop: 8 },
  muted: { color: colors.textMuted, fontSize: 14, marginTop: 8 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 },
  linkText: { color: colors.primaryBright, fontSize: 15, fontWeight: "700" },
  historyRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 14, alignSelf: "center" },
  historyText: { color: colors.primaryBright, fontSize: 13, fontWeight: "600" },
  input: {
    marginTop: 10,
    minHeight: 150,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    color: colors.text,
    padding: 14,
    fontSize: 16,
    lineHeight: 23
  },
  sub: { color: colors.textMuted, fontSize: 13, fontWeight: "700", marginTop: spacing.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  hint: { color: colors.textMuted, fontSize: 11, marginTop: 10 },
  doneRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  doneLabel: { color: colors.text, fontSize: 15, fontWeight: "700" },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center"
  },
  checkDone: { backgroundColor: colors.success, borderColor: colors.success },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm, textAlign: "center" },
  footer: {
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background
  },
  primary: {
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryText: { color: colors.onPrimary, fontSize: 15, fontWeight: "800" }
});
