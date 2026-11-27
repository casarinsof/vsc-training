import { useCallback, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import {
  blockLetter,
  isoDate,
  parseIso,
  workoutStatus,
  type AthleteWorkout,
  type AthleteWorkoutBlock
} from "@vsc-training/shared";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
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
import { ExerciseHistorySheet } from "../../components/ExerciseHistorySheet";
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
  const [historyBlock, setHistoryBlock] = useState<AthleteWorkoutBlock | null>(null);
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

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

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
            {workout.description.trim() ? (
              <View style={styles.intro}>
                <Text style={styles.introLabel}>Indicazioni del coach</Text>
                <Text style={styles.introText}>{workout.description}</Text>
              </View>
            ) : null}

            {actionError ? <Text style={styles.error}>{actionError}</Text> : null}

            {workout.warmup.trim() ? (
              <View style={styles.intro}>
                <Text style={styles.introLabel}>Riscaldamento</Text>
                <Text style={styles.introText}>{workout.warmup}</Text>
              </View>
            ) : null}

            {workout.blocks.map((block, i) => (
              <BlockCard
                key={block.id}
                block={block}
                letter={blockLetter(i)}
                onOpen={() => router.push({ pathname: "/block/[blockId]", params: { blockId: block.id, workoutId: workout.id } })}
                onToggle={() => saveBlock(block, block.result, !block.completed).catch(() => {})}
                onHistory={() => setHistoryBlock(block)}
              />
            ))}

            {workout.cooldown.trim() ? (
              <View style={styles.intro}>
                <Text style={styles.introLabel}>Defaticamento</Text>
                <Text style={styles.introText}>{workout.cooldown}</Text>
              </View>
            ) : null}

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
      <ExerciseHistorySheet
        visible={!!historyBlock}
        initialQuery={historyBlock?.title ?? ""}
        excludeBlockId={historyBlock?.id}
        onClose={() => setHistoryBlock(null)}
        onOpenWorkout={(wid) => {
          if (wid !== id) router.push(`/workout/${wid}`);
        }}
      />
    </SafeAreaView>
  );
}

function Linkified({ text, style }: { text: string; style: object }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <Text style={style}>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <Text key={i} style={styles.urlLink} onPress={() => Linking.openURL(part).catch(() => {})}>
            {part}
          </Text>
        ) : (
          part
        )
      )}
    </Text>
  );
}

function BlockCard({
  block,
  letter,
  onOpen,
  onToggle,
  onHistory
}: {
  block: AthleteWorkoutBlock;
  letter: string;
  onOpen: () => void;
  onToggle: () => void;
  onHistory: () => void;
}) {
  const hasResult = block.result.trim().length > 0;
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.cardLetter}>{letter}</Text>
        <TouchableOpacity
          onPress={onToggle}
          hitSlop={8}
          style={[styles.check, block.completed && styles.checkDone]}
          accessibilityLabel={block.completed ? "Segna come non fatto" : "Segna come fatto"}
        >
          <Ionicons name="checkmark" size={15} color={block.completed ? colors.background : colors.textMuted} />
        </TouchableOpacity>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle}>{block.title || "Blocco"}</Text>
        {block.instructions.trim() ? (
          <>
            <Text style={styles.label}>Istruzioni</Text>
            <Linkified text={block.instructions} style={styles.instructions} />
          </>
        ) : null}
        {block.videoUrl ? (
          <TouchableOpacity style={styles.video} onPress={() => Linking.openURL(block.videoUrl as string)}>
            <Ionicons name="play-circle-outline" size={17} color={colors.primary} />
            <Text style={styles.videoText}>Video</Text>
          </TouchableOpacity>
        ) : null}
        {hasResult ? (
          <View style={styles.resultBox}>
            <Text style={styles.resultLabel}>Il tuo risultato</Text>
            <Text style={styles.resultText}>{block.result}</Text>
          </View>
        ) : null}
        <TouchableOpacity style={styles.outlined} onPress={onOpen}>
          <Text style={styles.outlinedText}>
            {hasResult ? "Modifica" : "Aggiungi"} risultati per {letter}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.historyLink} onPress={onHistory} hitSlop={8}>
          <Ionicons name="time-outline" size={16} color={colors.primaryBright} />
          <Text style={styles.historyText}>Storico esercizio</Text>
        </TouchableOpacity>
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
  intro: { marginBottom: spacing.md },
  introLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  introText: { color: colors.text, fontSize: 16, lineHeight: 24, marginTop: 6 },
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
  cardBody: { backgroundColor: colors.surface, padding: spacing.md },
  cardTitle: { flex: 1, color: colors.text, fontSize: 19, fontWeight: "800", lineHeight: 26 },
  label: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 16 },
  instructions: { color: colors.text, fontSize: 15, lineHeight: 22, marginTop: 6 },
  video: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 14 },
  videoText: { color: colors.primaryBright, fontSize: 13, fontWeight: "700" },
  urlLink: { color: colors.primaryBright, textDecorationLine: "underline" },
  outlined: {
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16
  },
  outlinedText: { color: colors.primaryBright, fontSize: 14, fontWeight: "800" },
  historyLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 14 },
  historyText: { color: colors.primaryBright, fontSize: 13, fontWeight: "600" },
  resultBox: { backgroundColor: colors.surfaceRaised, borderRadius: radii.sm, padding: 12, marginTop: 14 },
  resultLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  resultText: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 3 },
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
