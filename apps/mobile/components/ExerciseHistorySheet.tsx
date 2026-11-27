import { useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import { parseIso } from "@vsc-training/shared";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { listExerciseHistory, type ExerciseHistoryEntry } from "../lib/workouts-sync";

const MONTHS = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"
];
const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

function fullDate(iso: string) {
  const p = parseIso(iso);
  const wd = WEEKDAYS[new Date(p.year, p.month - 1, p.day).getDay()];
  return `${wd} ${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

export function ExerciseHistorySheet({
  visible,
  initialQuery,
  excludeBlockId,
  onClose,
  onOpenWorkout
}: {
  visible: boolean;
  initialQuery: string;
  excludeBlockId?: string;
  onClose: () => void;
  onOpenWorkout: (workoutId: string) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [items, setItems] = useState<ExerciseHistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (visible) {
      setQuery(initialQuery);
      setDebounced(initialQuery);
    }
  }, [visible, initialQuery]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setItems(null);
    setError(null);
    listExerciseHistory(debounced, excludeBlockId)
      .then((r) => !cancelled && setItems(r))
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Errore di caricamento.");
        setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, debounced, excludeBlockId, retry]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.sheet}>
          <View style={styles.head}>
            <View style={styles.headSide} />
            <Text style={styles.title}>Storico esercizio</Text>
            <TouchableOpacity style={styles.headSide} onPress={onClose} accessibilityLabel="Chiudi">
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.search}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Cerca un esercizio"
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              autoCorrect={false}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery("")} accessibilityLabel="Cancella ricerca" hitSlop={10}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
            {items === null ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
            ) : error ? (
              <TouchableOpacity onPress={() => setRetry((n) => n + 1)}>
                <Text style={styles.error}>Impossibile caricare lo storico. Tocca per riprovare.</Text>
              </TouchableOpacity>
            ) : items.length === 0 ? (
              <Text style={styles.empty}>Nessun risultato precedente per questo esercizio.</Text>
            ) : (
              items.map((it) => (
                <View key={it.blockId} style={styles.card}>
                  <View style={styles.cardHead}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {it.title || "Blocco"}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        onClose();
                        onOpenWorkout(it.workoutId);
                      }}
                    >
                      <Text style={styles.viewLink}>Vedi allenamento</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.date}>{fullDate(it.scheduledOn)}</Text>
                  {it.instructions.trim() ? (
                    <View style={styles.instr}>
                      <Text style={styles.text}>{it.instructions}</Text>
                    </View>
                  ) : null}
                  <View style={styles.result}>
                    {it.result.trim() ? (
                      <Text style={styles.text}>{it.result}</Text>
                    ) : (
                      <Text style={styles.noResult}>Nessun risultato inserito.</Text>
                    )}
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    height: "92%",
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    overflow: "hidden"
  },
  head: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.sm, paddingHorizontal: spacing.sm },
  headSide: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, textAlign: "center", color: colors.text, fontSize: 17, fontWeight: "800" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: spacing.md,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 0 },
  list: { padding: spacing.md, paddingBottom: 40 },
  empty: { color: colors.textMuted, fontSize: 14, textAlign: "center", marginTop: spacing.xl },
  error: { color: colors.danger, fontSize: 13, textAlign: "center", marginTop: spacing.xl },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: spacing.md,
    overflow: "hidden"
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: spacing.md, paddingBottom: 2 },
  cardTitle: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "800" },
  viewLink: { color: colors.primaryBright, fontSize: 13, fontWeight: "700" },
  date: { color: colors.textMuted, fontSize: 13, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  instr: { backgroundColor: colors.surfaceRaised, padding: spacing.md },
  result: { padding: spacing.md },
  text: { color: colors.text, fontSize: 14, lineHeight: 21 },
  noResult: { color: colors.textMuted, fontSize: 14, fontStyle: "italic" }
});
