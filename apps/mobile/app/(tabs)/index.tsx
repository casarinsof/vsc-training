import { useCallback, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import {
  addDays,
  blockLetter,
  groupByDate,
  isoDate,
  parseIso,
  splitUpcomingPast,
  workoutStatus,
  type AthleteWorkout
} from "@vsc-training/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "../../components/Logo";
import { EmptyBlock, ErrorBlock, LoadingBlock, StatusBadge } from "../../components/WorkoutUi";
import { useAuth } from "../../lib/auth";
import { listWorkouts } from "../../lib/workouts-sync";

const UPCOMING_DAYS = 28;
const MONTHS = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
  "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"
];
const WEEKDAYS = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];

function dateLabel(iso: string, today: string): string {
  if (iso === today) return "Oggi";
  if (iso === addDays(today, 1)) return "Domani";
  const p = parseIso(iso);
  const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  return `${WEEKDAYS[dow]} ${p.day} ${MONTHS[p.month - 1].toLowerCase()}`;
}

function monthRange(year: number, month: number) {
  const mm = String(month).padStart(2, "0");
  const last = new Date(year, month, 0).getDate();
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` };
}

export default function WorkoutsScreen() {
  const { session } = useAuth();
  const router = useRouter();
  const today = isoDate(new Date());
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const now = new Date();
  const [month, setMonth] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [workouts, setWorkouts] = useState<AthleteWorkout[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const range = useMemo(
    () =>
      tab === "upcoming"
        ? { from: today, to: addDays(today, UPCOMING_DAYS) }
        : monthRange(month.year, month.month),
    [tab, today, month]
  );

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setWorkouts(null);
      setError(null);
      try {
        setWorkouts(await listWorkouts(range.from, range.to));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Errore di caricamento.");
        setWorkouts((cur) => cur ?? []);
      }
    },
    [range]
  );

  // Ricarica a ogni cambio di segmento/mese e quando si torna dal dettaglio.
  useFocusEffect(
    useCallback(() => {
      load(true);
    }, [load])
  );

  function changeTab(next: "upcoming" | "past") {
    if (next === tab) return;
    setWorkouts(null);
    setTab(next);
  }

  function shiftMonth(delta: number) {
    setWorkouts(null);
    setMonth((m) => {
      const idx = m.year * 12 + (m.month - 1) + delta;
      return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
    });
  }

  async function onRefresh() {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  }

  const days = useMemo(() => {
    if (!workouts) return [];
    const { upcoming, past } = splitUpcomingPast(workouts, today);
    const list = tab === "upcoming" ? upcoming : past;
    return Array.from(groupByDate(list).entries()).sort((a, b) =>
      tab === "upcoming" ? a[0].localeCompare(b[0]) : b[0].localeCompare(a[0])
    );
  }, [workouts, tab, today]);

  const name = (session?.user.user_metadata?.full_name as string | undefined)?.split(" ")[0];
  const restToday = tab === "upcoming" && workouts !== null && !error && !days.some(([d]) => d === today);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View>
            <Text style={styles.greeting}>{name ? `Ciao, ${name}` : "Ciao"}</Text>
            <Text style={styles.subtitle}>I tuoi allenamenti</Text>
          </View>
          <Logo variant="mark" width={52} />
        </View>
        <View style={styles.segment}>
          {(["upcoming", "past"] as const).map((key) => (
            <TouchableOpacity
              key={key}
              style={[styles.segmentItem, tab === key && styles.segmentActive]}
              onPress={() => changeTab(key)}
            >
              <Text style={[styles.segmentText, tab === key && styles.segmentTextActive]}>
                {key === "upcoming" ? "Prossimi" : "Passati"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {tab === "past" ? (
          <View style={styles.monthNav}>
            <TouchableOpacity style={styles.monthBtn} onPress={() => shiftMonth(-1)} accessibilityLabel="Mese precedente">
              <Ionicons name="chevron-back" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={styles.monthLabel}>
              {MONTHS[month.month - 1]} {month.year}
            </Text>
            <TouchableOpacity style={styles.monthBtn} onPress={() => shiftMonth(1)} accessibilityLabel="Mese successivo">
              <Ionicons name="chevron-forward" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {workouts === null ? (
          <LoadingBlock />
        ) : error ? (
          <ErrorBlock message={`Impossibile caricare gli allenamenti. ${error}`} onRetry={() => load()} />
        ) : (
          <>
            {restToday ? <Text style={styles.rest}>Oggi riposo</Text> : null}
            {days.length === 0 ? (
              <EmptyBlock
                text={tab === "upcoming" ? "Nessun allenamento in programma" : "Nessun allenamento questo mese"}
              />
            ) : (
              days.map(([date, list]) => (
                <View key={date} style={styles.dayCard}>
                  {list.map((w, i) => {
                    const status = workoutStatus(w, today);
                    return (
                      <TouchableOpacity
                        key={w.id}
                        activeOpacity={0.8}
                        style={[styles.workout, i > 0 && styles.workoutDivider]}
                        onPress={() => router.push(`/workout/${w.id}` as never)}
                      >
                        {i === 0 ? (
                          <View style={styles.dayHead}>
                            <Text style={[styles.dayLabel, date === today && styles.dayToday]}>
                              {dateLabel(date, today)}
                            </Text>
                            <StatusBadge status={status} />
                          </View>
                        ) : (
                          <View style={styles.dayHeadRight}>
                            <StatusBadge status={status} />
                          </View>
                        )}
                        <Text style={styles.workoutTitle}>{w.title || "Allenamento"}</Text>
                        {w.blocks.map((b, bi) => (
                          <View key={b.id} style={styles.blockRow}>
                            <View style={[styles.chip, b.completed && styles.chipDone]}>
                              <Text style={[styles.chipText, b.completed && styles.chipTextDone]}>
                                {blockLetter(bi)}
                              </Text>
                            </View>
                            <Text style={styles.blockTitle} numberOfLines={1}>
                              {b.title || "Blocco"}
                            </Text>
                          </View>
                        ))}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.md },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  greeting: { color: colors.text, fontSize: 28, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  segment: {
    flexDirection: "row",
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3
  },
  segmentItem: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: radii.pill },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { color: colors.textMuted, fontWeight: "700", fontSize: 14 },
  segmentTextActive: { color: colors.onPrimary },
  monthNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.md },
  monthBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  monthLabel: { color: colors.text, fontSize: 16, fontWeight: "800" },
  scroll: { paddingHorizontal: spacing.md, paddingBottom: 40, flexGrow: 1 },
  rest: { color: colors.textMuted, fontSize: 13, marginBottom: spacing.md },
  dayCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
    overflow: "hidden"
  },
  workout: { padding: spacing.md },
  workoutDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  dayHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  dayHeadRight: { position: "absolute", top: spacing.md, right: spacing.md },
  dayLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  dayToday: { color: colors.primaryBright },
  workoutTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 10, paddingRight: 34 },
  blockRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  chip: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: colors.surfaceRaised,
    alignItems: "center",
    justifyContent: "center"
  },
  chipDone: { backgroundColor: "rgba(63,207,127,0.16)" },
  chipText: { color: colors.textMuted, fontSize: 11, fontWeight: "800" },
  chipTextDone: { color: colors.success },
  blockTitle: { color: colors.text, fontSize: 14, flex: 1 }
});
