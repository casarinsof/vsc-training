import { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import {
  blockKindLabels,
  blockLetter,
  isoDate,
  parseIso,
  workoutStatus,
  type AthleteWorkout,
  type AthleteWorkoutBlock
} from "@vsc-training/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBadge, ErrorBlock, LoadingBlock } from "../../components/WorkoutUi";
import { WorkoutMedia } from "../../components/WorkoutMedia";
import { completeWorkout, getWorkout, reopenWorkout, saveBlockResult } from "../../lib/workouts-sync";

const MONTHS = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"
];

function longDate(iso: string) {
  const p = parseIso(iso);
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

function msg(e: unknown) {
  return e instanceof Error ? e.message : "Errore sconosciuto.";
}

export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [workout, setWorkout] = useState<AthleteWorkout | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetRpe, setSheetRpe] = useState("");
  const [sheetFeedback, setSheetFeedback] = useState("");
  const [sheetError, setSheetError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const w = await getWorkout(id);
      if (!w) setLoadError("Allenamento non trovato.");
      setWorkout(w);
    } catch (e) {
      setLoadError(msg(e));
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveBlock(block: AthleteWorkoutBlock, result: string, completed: boolean) {
    setActionError(null);
    try {
      await saveBlockResult(block.id, result, completed);
      await load();
    } catch (e) {
      setActionError(`Salvataggio non riuscito. ${msg(e)}`);
      throw e;
    }
  }

  async function submitSheet() {
    if (!workout) return;
    const raw = sheetRpe.trim();
    let rpe: number | null = null;
    if (raw !== "") {
      rpe = Number(raw.replace(",", "."));
      if (Number.isNaN(rpe) || rpe < 0 || rpe > 10) {
        setSheetError("L'RPE deve essere un numero tra 0 e 10.");
        return;
      }
    }
    setBusy(true);
    setSheetError(null);
    try {
      await completeWorkout(workout.id, rpe, sheetFeedback.trim(), null);
      setSheetOpen(false);
      await load();
    } catch (e) {
      setSheetError(`Salvataggio non riuscito. ${msg(e)}`);
    }
    setBusy(false);
  }

  async function reopen() {
    if (!workout) return;
    setBusy(true);
    setActionError(null);
    try {
      await reopenWorkout(workout.id);
      await load();
    } catch (e) {
      setActionError(`Operazione non riuscita. ${msg(e)}`);
    }
    setBusy(false);
  }

  const status = workout ? workoutStatus(workout, isoDate(new Date())) : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.topbar}>
        <TouchableOpacity style={styles.back} onPress={() => router.back()} accessibilityLabel="Indietro">
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>{workout ? longDate(workout.scheduledOn) : "Allenamento"}</Text>
        <View style={styles.back}>{status ? <StatusBadge status={status} /> : null}</View>
      </View>

      {loading ? (
        <LoadingBlock />
      ) : loadError || !workout ? (
        <ErrorBlock message={loadError ?? "Allenamento non trovato."} onRetry={load} />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>{workout.title || "Allenamento"}</Text>
            {workout.description ? (
              <View style={styles.note}>
                <Text style={styles.noteLabel}>NOTA DEL COACH</Text>
                <Text style={styles.noteText}>{workout.description}</Text>
              </View>
            ) : null}

            {actionError ? <Text style={styles.error}>{actionError}</Text> : null}

            {workout.blocks.map((block, i) => (
              <BlockCard
                key={block.id}
                block={block}
                letter={blockLetter(i)}
                onSave={(result, completed) => saveBlock(block, result, completed)}
              />
            ))}

            {workout.completedAt ? (
              <View>
                <View style={styles.doneBox}>
                  <View style={styles.doneHead}>
                    <Ionicons name="checkmark-circle" size={19} color={colors.success} />
                    <Text style={styles.doneText}>Completato</Text>
                    {workout.sessionRpe !== null ? (
                      <Text style={styles.doneRpe}>RPE {String(workout.sessionRpe).replace(".", ",")}</Text>
                    ) : null}
                  </View>
                  {workout.athleteFeedback ? <Text style={styles.feedback}>{workout.athleteFeedback}</Text> : null}
                </View>
                <TouchableOpacity onPress={reopen} disabled={busy}>
                  <Text style={styles.link}>Riapri allenamento</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.primary}
                onPress={() => {
                  setSheetError(null);
                  setSheetOpen(true);
                }}
              >
                <Ionicons name="checkmark" size={19} color={colors.onPrimary} />
                <Text style={styles.primaryText}>Completa allenamento</Text>
              </TouchableOpacity>
            )}

            <WorkoutMedia athleteWorkoutId={workout.id} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Completa allenamento</Text>
            <Text style={styles.label}>RPE della sessione (0-10, facoltativo)</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              placeholder="Es. 7"
              placeholderTextColor={colors.textMuted}
              value={sheetRpe}
              onChangeText={setSheetRpe}
            />
            <Text style={styles.label}>Feedback (facoltativo)</Text>
            <TextInput
              style={styles.input}
              placeholder="Come è andata?"
              placeholderTextColor={colors.textMuted}
              value={sheetFeedback}
              onChangeText={setSheetFeedback}
              multiline
            />
            {sheetError ? <Text style={[styles.error, { marginTop: 10 }]}>{sheetError}</Text> : null}
            <TouchableOpacity style={[styles.primary, { marginTop: 16 }]} onPress={submitSheet} disabled={busy}>
              <Text style={styles.primaryText}>{busy ? "Salvataggio..." : "Conferma"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSheetOpen(false)}>
              <Text style={styles.link}>Annulla</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function BlockCard({
  block,
  letter,
  onSave
}: {
  block: AthleteWorkoutBlock;
  letter: string;
  onSave: (result: string, completed: boolean) => Promise<void>;
}) {
  const [text, setText] = useState(block.result);
  useEffect(() => setText(block.result), [block.result]);

  function save(result: string, completed: boolean) {
    onSave(result, completed).catch(() => {});
  }

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={styles.kindBadge}>
          <Text style={styles.kindText}>{blockKindLabels[block.kind]}</Text>
        </View>
        <Text style={styles.cardLetter}>{letter}</Text>
        <TouchableOpacity
          onPress={() => save(text, !block.completed)}
          style={[styles.check, block.completed && styles.checkDone]}
          accessibilityLabel={block.completed ? "Segna come non fatto" : "Segna come fatto"}
        >
          <Ionicons name="checkmark" size={15} color={block.completed ? colors.background : colors.textMuted} />
        </TouchableOpacity>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle}>{block.title || "Blocco"}</Text>
        {block.instructions ? (
          <>
            <Text style={styles.label}>Istruzioni</Text>
            <Text style={styles.instructions}>{block.instructions}</Text>
          </>
        ) : null}
        {block.notes ? <Text style={styles.notes}>{block.notes}</Text> : null}
        {block.rpe !== null ? (
          <View style={styles.rpe}>
            <Ionicons name="speedometer-outline" size={13} color={colors.primary} />
            <Text style={styles.rpeText}>RPE target {block.rpe}</Text>
          </View>
        ) : null}
        {block.videoUrl ? (
          <TouchableOpacity style={styles.video} onPress={() => Linking.openURL(block.videoUrl as string)}>
            <Ionicons name="play-circle-outline" size={17} color={colors.primary} />
            <Text style={styles.videoText}>Guarda il video dimostrativo</Text>
          </TouchableOpacity>
        ) : null}
        <Text style={styles.label}>Risultato</Text>
        <TextInput
          style={styles.input}
          placeholder={`Aggiungi risultati per ${letter}`}
          placeholderTextColor={colors.textMuted}
          value={text}
          onChangeText={setText}
          onBlur={() => {
            if (text !== block.result) save(text, block.completed);
          }}
          multiline
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  topTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  scroll: { padding: spacing.md, paddingBottom: 48 },
  title: { color: colors.text, fontSize: 26, fontWeight: "800", marginBottom: spacing.md },
  note: { backgroundColor: colors.primaryMuted, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.md },
  noteLabel: { color: colors.primaryBright, fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  noteText: { color: colors.text, fontSize: 13, lineHeight: 19, marginTop: 5 },
  error: { color: colors.danger, fontSize: 13, marginBottom: spacing.md, textAlign: "center" },
  card: { borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md, overflow: "hidden" },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: spacing.md,
    paddingVertical: 11
  },
  kindBadge: { backgroundColor: colors.background, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5 },
  kindText: { color: colors.primaryBright, fontSize: 9, fontWeight: "900", letterSpacing: 1 },
  cardLetter: { color: colors.text, fontSize: 15, fontWeight: "900" },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center"
  },
  checkDone: { backgroundColor: colors.success, borderColor: colors.success },
  cardBody: { backgroundColor: colors.surface, padding: spacing.lg },
  cardTitle: { color: colors.text, fontSize: 19, fontWeight: "800", lineHeight: 26 },
  label: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 16 },
  instructions: { color: colors.text, fontSize: 14, lineHeight: 22, marginTop: 10 },
  notes: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 10 },
  rpe: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16 },
  rpeText: { color: colors.primaryBright, fontSize: 12, fontWeight: "700" },
  video: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 14 },
  videoText: { color: colors.primaryBright, fontSize: 12, fontWeight: "700" },
  input: {
    marginTop: 10,
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    color: colors.text,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14
  },
  primary: {
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 6
  },
  primaryText: { color: colors.onPrimary, fontSize: 15, fontWeight: "800" },
  doneBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.success,
    borderRadius: radii.md,
    padding: spacing.md
  },
  doneHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  doneText: { color: colors.success, fontSize: 15, fontWeight: "800", flex: 1 },
  doneRpe: { color: colors.text, fontSize: 13, fontWeight: "700" },
  feedback: { color: colors.textMuted, fontSize: 13, marginTop: 8, lineHeight: 19 },
  link: { color: colors.textMuted, fontSize: 13, textAlign: "center", marginTop: 14, textDecorationLine: "underline" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.lg,
    paddingBottom: 36
  },
  sheetTitle: { color: colors.text, fontSize: 19, fontWeight: "800" }
});
