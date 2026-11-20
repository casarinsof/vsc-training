import { useEffect, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import {
  blockKindLabels,
  blockLetter,
  hasVideo,
  trainingPrograms,
  type WorkoutBlock
} from "@vsc-training/shared";
import { fetchAthleteWorkoutFromSupabase, type SyncedWorkoutView } from "../../lib/program-sync";
import { useAuth } from "../../lib/auth";
import { hasSupabaseConfig, supabase } from "../../lib/supabase";
import {
  Linking,
  Modal,
  ScrollView,
  TextInput,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WorkoutMedia } from "../../components/WorkoutMedia";

const dateLabel = new Date().toLocaleDateString("it-IT", {
  day: "numeric",
  month: "long",
  year: "numeric"
});

export default function TodayScreen() {
  const fallbackProgram = trainingPrograms[0];
  const localWeekNumbers = fallbackProgram.weeks.map((item) => item.weekNumber);
  const [activeWeekNumber, setActiveWeekNumber] = useState(localWeekNumbers[0] ?? 1);
  const [syncedView, setSyncedView] = useState<SyncedWorkoutView | null>(null);
  const [loadingSync, setLoadingSync] = useState(false);
  const [syncLoaded, setSyncLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { session } = useAuth();
  const athleteId = session?.user.id ?? "";

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!hasSupabaseConfig || !athleteId) {
        setSyncedView(null);
        return;
      }

      setLoadingSync(true);
      setLoadError(false);
      try {
        const synced = await fetchAthleteWorkoutFromSupabase(athleteId, activeWeekNumber);
        if (!cancelled) setSyncedView(synced);
      } catch {
        if (!cancelled) setLoadError(true);
      }
      if (!cancelled) {
        setLoadingSync(false);
        setSyncLoaded(true);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [activeWeekNumber, athleteId, reloadKey]);

  useEffect(() => {
    if (syncedView && syncedView.weekNumber !== activeWeekNumber) {
      setActiveWeekNumber(syncedView.weekNumber);
    }
  }, [activeWeekNumber, syncedView]);

  const localWeek =
    fallbackProgram.weeks.find((item) => item.weekNumber === activeWeekNumber) ??
    fallbackProgram.weeks[0];
  const localWorkout = localWeek?.days[0]?.workouts[0] ?? null;
  const remote = hasSupabaseConfig;

  const weekNumbers = remote ? (syncedView?.weekNumbers ?? []) : localWeekNumbers;
  const workout = remote ? (syncedView?.workout ?? null) : localWorkout;
  const programName = remote ? (syncedView?.programName ?? "") : fallbackProgram.name;
  const weekLabel = remote ? (syncedView?.weekLabel ?? "") : syncedView?.weekLabel ?? localWeek?.label ?? `Week ${activeWeekNumber}`;

  const [results, setResults] = useState<Record<string, BlockResult>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const synced = Boolean(syncedView?.workout) && Boolean(athleteId);

  useEffect(() => {
    setResults({});
    setSaveError(null);
    if (!synced || !supabase || !workout) return;
    let cancelled = false;
    const ids = workout.blocks.map((b) => b.id);
    supabase
      .from("block_results")
      .select("block_id,result,completed")
      .eq("athlete_id", athleteId)
      .in("block_id", ids)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setSaveError("Impossibile caricare i risultati salvati.");
          return;
        }
        const next: Record<string, BlockResult> = {};
        for (const row of data ?? []) {
          next[row.block_id as string] = {
            completed: Boolean(row.completed),
            result: (row.result as string | null) ?? ""
          };
        }
        setResults(next);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout?.id, synced, athleteId]);

  const scheduledFor =
    syncedView?.scheduledFor ??
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
  const [logCompleted, setLogCompleted] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetRpe, setSheetRpe] = useState("");
  const [sheetFeedback, setSheetFeedback] = useState("");
  const [logBusy, setLogBusy] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);

  useEffect(() => {
    setLogCompleted(false);
    setLogError(null);
    if (!synced || !supabase || !workout) return;
    let cancelled = false;
    supabase
      .from("workout_logs")
      .select("status")
      .eq("workout_id", workout.id)
      .eq("athlete_id", athleteId)
      .eq("scheduled_for", scheduledFor)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setLogCompleted(data?.status === "completato");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout?.id, synced, athleteId, scheduledFor]);

  async function saveLog(completed: boolean) {
    if (!workout) return;
    setLogBusy(true);
    setLogError(null);
    if (synced && supabase) {
      const rpe = sheetRpe.trim() === "" ? null : Number(sheetRpe.replace(",", "."));
      const row: Record<string, unknown> = {
        workout_id: workout.id,
        athlete_id: athleteId,
        scheduled_for: scheduledFor,
        status: completed ? "completato" : "programmato",
        completed_at: completed ? new Date().toISOString() : null
      };
      if (completed) {
        row.session_rpe = rpe;
        row.athlete_feedback = sheetFeedback.trim() || null;
      }
      const { error } = await supabase
        .from("workout_logs")
        .upsert(row, { onConflict: "workout_id,athlete_id,scheduled_for" });
      if (error) {
        setLogBusy(false);
        setLogError("Salvataggio non riuscito. Riprova.");
        return;
      }
    }
    setLogBusy(false);
    setLogCompleted(completed);
    setSheetOpen(false);
  }

  function submitSheet() {
    const rpe = sheetRpe.trim();
    if (rpe !== "") {
      const n = Number(rpe.replace(",", "."));
      if (Number.isNaN(n) || n < 0 || n > 10) {
        setLogError("L'RPE deve essere un numero tra 0 e 10.");
        return;
      }
    }
    saveLog(true);
  }

  async function saveBlock(blockId: string, patch: Partial<BlockResult>) {
    const previous = results[blockId] ?? { completed: false, result: "" };
    const next = { ...previous, ...patch };
    setResults((cur) => ({ ...cur, [blockId]: next }));
    if (!synced || !supabase) return;
    setSaveError(null);
    const { error } = await supabase.from("block_results").upsert(
      {
        block_id: blockId,
        athlete_id: athleteId,
        completed: next.completed,
        result: next.result || null
      },
      { onConflict: "block_id,athlete_id" }
    );
    if (error) {
      setResults((cur) => ({ ...cur, [blockId]: previous }));
      setSaveError("Salvataggio non riuscito. Riprova.");
    }
  }

  const title = useMemo(
    () => `${programName.toUpperCase()} _ ${weekLabel.toUpperCase()}`,
    [programName, weekLabel]
  );

  function toggleDone(blockId: string) {
    saveBlock(blockId, { completed: !(results[blockId]?.completed ?? false) });
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.headerIcon}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerDate}>{dateLabel}</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity style={styles.headerIcon}>
              <Ionicons name="timer-outline" size={22} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerIcon}>
              <Ionicons name="chatbubble-outline" size={21} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.headerTitle}>{title}</Text>
        <Text style={styles.headerMeta}>{workout ? `${workout.blocks.length} blocchi` : "Nessun workout"}</Text>
        <Text style={styles.headerSync}>
          {hasSupabaseConfig && athleteId
            ? loadingSync
              ? "Sincronizzazione dati..."
              : "Dati sincronizzati"
            : "Modalità demo locale"}
        </Text>
        <View style={styles.weekTabs}>
          {weekNumbers.map((weekNumber) => (
            <TouchableOpacity
              key={weekNumber}
              style={[styles.weekTab, weekNumber === activeWeekNumber && styles.weekTabActive]}
              onPress={() => setActiveWeekNumber(weekNumber)}
            >
              <Text
                style={[
                  styles.weekTabText,
                  weekNumber === activeWeekNumber && styles.weekTabTextActive
                ]}
              >
                S{weekNumber}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {workout?.notes ? (
          <View style={styles.coachNote}>
            <Text style={styles.coachNoteLabel}>NOTA DEL COACH</Text>
            <Text style={styles.coachNoteText}>{workout.notes}</Text>
          </View>
        ) : null}

        {loadError ? (
          <TouchableOpacity onPress={() => setReloadKey((k) => k + 1)}>
            <Text style={styles.errorText}>Impossibile caricare il programma. Tocca per riprovare.</Text>
          </TouchableOpacity>
        ) : null}
        {saveError ? <Text style={styles.errorText}>{saveError}</Text> : null}

        {workout ? (
          workout.blocks.map((block, index) => (
          <BlockCard
            key={block.id}
            block={block}
            letter={blockLetter(index)}
            done={results[block.id]?.completed ?? false}
            savedResult={results[block.id]?.result ?? ""}
            onToggle={() => toggleDone(block.id)}
            onSaveResult={(text) => saveBlock(block.id, { result: text })}
          />
          ))
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateTitle}>Nessun allenamento in programma oggi</Text>
            <Text style={styles.emptyStateText}>
              {remote && !syncedView && syncLoaded
                ? "Il tuo coach non ti ha ancora assegnato un programma."
                : remote && !syncLoaded
                  ? "Caricamento..."
                  : "Non c'è nessun workout per questa giornata."}
            </Text>
          </View>
        )}

        {workout ? (
          logCompleted ? (
            <View>
              <View style={[styles.complete, styles.completeDone]}>
                <Ionicons name="checkmark-circle" size={19} color={colors.primary} />
                <Text style={[styles.completeText, { color: colors.primary }]}>Completato</Text>
              </View>
              {logError ? <Text style={styles.errorText}>{logError}</Text> : null}
              <TouchableOpacity onPress={() => saveLog(false)} disabled={logBusy}>
                <Text style={styles.undoText}>Annulla completamento</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.complete}
              onPress={() => {
                setLogError(null);
                setSheetOpen(true);
              }}
            >
              <Ionicons name="checkmark" size={19} color={colors.background} />
              <Text style={styles.completeText}>Completa allenamento</Text>
            </TouchableOpacity>
          )
        ) : null}

        <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
          <View style={styles.backdrop}>
            <View style={styles.sheet}>
              <Text style={styles.sheetTitle}>Completa allenamento</Text>
              <Text style={styles.instructionsLabel}>RPE della sessione (0-10, facoltativo)</Text>
              <TextInput
                style={styles.resultInput}
                keyboardType="decimal-pad"
                placeholder="Es. 7"
                placeholderTextColor={colors.textMuted}
                value={sheetRpe}
                onChangeText={setSheetRpe}
              />
              <Text style={styles.instructionsLabel}>Feedback (facoltativo)</Text>
              <TextInput
                style={styles.resultInput}
                placeholder="Come è andata?"
                placeholderTextColor={colors.textMuted}
                value={sheetFeedback}
                onChangeText={setSheetFeedback}
                multiline
              />
              {logError ? <Text style={[styles.errorText, { marginTop: 10 }]}>{logError}</Text> : null}
              <TouchableOpacity style={[styles.complete, { marginTop: 16 }]} onPress={submitSheet} disabled={logBusy}>
                <Text style={styles.completeText}>{logBusy ? "Salvataggio..." : "Conferma"}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSheetOpen(false)}>
                <Text style={styles.undoText}>Annulla</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {workout ? <WorkoutMedia workoutId={workout.id} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

interface BlockCardProps {
  block: WorkoutBlock;
  letter: string;
  done: boolean;
  savedResult: string;
  onToggle: () => void;
  onSaveResult: (text: string) => void;
}

interface BlockResult {
  completed: boolean;
  result: string;
}

/** Riproduce il blocco così come l'ha scritto il coach, senza riformattarlo. */
function BlockCard({ block, letter, done, savedResult, onToggle, onSaveResult }: BlockCardProps) {
  const [text, setText] = useState(savedResult);
  useEffect(() => setText(savedResult), [savedResult]);
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={styles.kindBadge}>
          <Text style={styles.kindText}>{blockKindLabels[block.kind]}</Text>
        </View>
        <Text style={styles.cardLetter}>{letter}</Text>
        <TouchableOpacity onPress={onToggle} style={[styles.check, done && styles.checkDone]}>
          <Ionicons
            name="checkmark"
            size={15}
            color={done ? colors.background : colors.textMuted}
          />
        </TouchableOpacity>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.cardTitle}>{block.title || "Blocco"}</Text>

        <Text style={styles.instructionsLabel}>Istruzioni</Text>
        <Text style={styles.instructions}>{block.instructions}</Text>

        {block.rpe !== null ? (
          <View style={styles.rpe}>
            <Ionicons name="speedometer-outline" size={13} color={colors.primary} />
            <Text style={styles.rpeText}>RPE target {block.rpe}</Text>
          </View>
        ) : null}

        {hasVideo(block) ? (
          <TouchableOpacity
            style={styles.videoButton}
            onPress={() => Linking.openURL(block.videoUrl)}
          >
            <Ionicons name="play-circle-outline" size={17} color={colors.primary} />
            <Text style={styles.videoText}>Guarda il video dimostrativo</Text>
          </TouchableOpacity>
        ) : null}

        <Text style={styles.instructionsLabel}>Risultato</Text>
        <TextInput
          style={styles.resultInput}
          placeholder={`Aggiungi risultati per ${letter}`}
          placeholderTextColor={colors.textMuted}
          value={text}
          onChangeText={setText}
          onBlur={() => {
            if (text !== savedResult) onSaveResult(text);
          }}
          multiline
        />

        <TouchableOpacity style={styles.history}>
          <Ionicons name="time-outline" size={14} color={colors.textMuted} />
          <Text style={styles.historyText}>Storico del blocco</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerIcon: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  headerActions: { flexDirection: "row" },
  headerDate: { color: colors.text, fontSize: 17, fontWeight: "800" },
  headerTitle: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.8,
    textAlign: "center",
    marginTop: 2
  },
  headerMeta: { color: colors.textMuted, fontSize: 11, textAlign: "center", marginTop: 3 },
  headerSync: { color: colors.textMuted, fontSize: 10, textAlign: "center", marginTop: 4 },
  weekTabs: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginTop: 10,
    flexWrap: "wrap"
  },
  weekTab: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.surface
  },
  weekTabActive: { borderColor: colors.primary, backgroundColor: colors.primaryMuted },
  weekTabText: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  weekTabTextActive: { color: colors.primary },
  scroll: { padding: spacing.md, paddingBottom: 42 },
  emptyState: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    marginBottom: spacing.md
  },
  emptyStateTitle: { color: colors.text, fontSize: 15, fontWeight: "800", textAlign: "center", marginBottom: 6 },
  completeDone: { backgroundColor: colors.primaryMuted, borderWidth: 1, borderColor: colors.primary },
  undoText: { color: colors.textMuted, fontSize: 12, textAlign: "center", marginTop: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.lg,
    paddingBottom: 36
  },
  sheetTitle: { color: colors.text, fontSize: 19, fontWeight: "800" },
  emptyStateText: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
  coachNote: {
    backgroundColor: colors.primaryMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  coachNoteLabel: { color: colors.primary, fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  coachNoteText: { color: colors.text, fontSize: 12, lineHeight: 18, marginTop: 5 },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
    overflow: "hidden"
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: spacing.md,
    paddingVertical: 11
  },
  kindBadge: {
    backgroundColor: colors.background,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5
  },
  kindText: { color: colors.primary, fontSize: 9, fontWeight: "900", letterSpacing: 1 },
  cardLetter: { color: colors.text, fontSize: 15, fontWeight: "900" },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center"
  },
  checkDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  cardBody: { backgroundColor: colors.surface, padding: spacing.lg },
  cardTitle: { color: colors.text, fontSize: 19, fontWeight: "800", lineHeight: 26 },
  instructionsLabel: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 16 },
  instructions: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 23,
    marginTop: 12
  },
  rpe: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16 },
  rpeText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  videoButton: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 14 },
  videoText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  errorText: { color: "#ff6b6b", fontSize: 12, marginBottom: spacing.md, textAlign: "center" },
  resultInput: {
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
  results: {
    marginTop: 22,
    height: 50,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  resultsText: { color: colors.primary, fontSize: 14, fontWeight: "800" },
  history: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 14
  },
  historyText: { color: colors.textMuted, fontSize: 12 },
  complete: {
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 6
  },
  completeText: { color: colors.background, fontSize: 15, fontWeight: "800" }
});
