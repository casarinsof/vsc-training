import { useCallback, useState } from "react";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import { addDays, compliance, isoDate, parseIso, type AthleteWorkout } from "@vsc-training/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "../../components/Logo";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../../components/WorkoutUi";
import { listWorkouts } from "../../lib/workouts-sync";

function shortDate(iso: string) {
  const p = parseIso(iso);
  return `${p.day}/${String(p.month).padStart(2, "0")}/${p.year}`;
}

export default function ProgressScreen() {
  const router = useRouter();
  const [workouts, setWorkouts] = useState<AthleteWorkout[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const today = isoDate(new Date());
    try {
      setWorkouts(await listWorkouts(addDays(today, -89), today));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore di caricamento.");
      setWorkouts((cur) => cur ?? []);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const today = isoDate(new Date());
  const done = (workouts ?? [])
    .filter((w) => w.completedAt)
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const rpes = done.filter((w) => w.sessionRpe !== null).map((w) => w.sessionRpe as number);
  const avgRpe = rpes.length ? (rpes.reduce((s, n) => s + n, 0) / rpes.length).toFixed(1).replace(".", ",") : "—";

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={styles.brandRow}>
          <View>
            <Text style={styles.title}>Progressi</Text>
            <Text style={styles.subtitle}>Ultimi 90 giorni</Text>
          </View>
          <Logo variant="mark" width={52} />
        </View>

        {workouts === null ? (
          <LoadingBlock />
        ) : error ? (
          <ErrorBlock message={`Impossibile caricare i progressi. ${error}`} onRetry={load} />
        ) : (
          <>
            <Text style={styles.section}>Aderenza</Text>
            <View style={styles.row}>
              {[7, 30, 90].map((days) => {
                const c = compliance(workouts, today, days);
                return (
                  <View key={days} style={styles.stat}>
                    <Text style={styles.statValue}>{c.pct === null ? "—" : `${c.pct}%`}</Text>
                    <Text style={styles.statLabel}>{days} giorni</Text>
                    <Text style={styles.statSub}>
                      {c.done}/{c.scheduled}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.row}>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{done.length}</Text>
                <Text style={styles.statLabel}>Sessioni completate</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{avgRpe}</Text>
                <Text style={styles.statLabel}>RPE medio</Text>
              </View>
            </View>

            <Text style={styles.section}>Ultime sessioni</Text>
            {done.length === 0 ? (
              <EmptyBlock text="Nessuna sessione completata" />
            ) : (
              done.slice(0, 10).map((w) => (
                <TouchableOpacity
                  key={w.id}
                  style={styles.item}
                  onPress={() => router.push(`/workout/${w.id}` as never)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{w.title || "Allenamento"}</Text>
                    <Text style={styles.itemSub}>{shortDate(w.scheduledOn)}</Text>
                  </View>
                  {w.sessionRpe !== null ? (
                    <Text style={styles.itemRpe}>RPE {String(w.sessionRpe).replace(".", ",")}</Text>
                  ) : null}
                </TouchableOpacity>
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
  scroll: { padding: spacing.md, paddingBottom: 40 },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.text, fontSize: 28, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  section: { color: colors.text, fontSize: 16, fontWeight: "800", marginTop: spacing.lg, marginBottom: spacing.sm },
  row: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.sm },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md
  },
  statValue: { color: colors.primary, fontSize: 26, fontWeight: "800" },
  statLabel: { color: colors.text, fontSize: 12, marginTop: 4 },
  statSub: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm
  },
  itemTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  itemSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  itemRpe: { color: colors.primary, fontSize: 13, fontWeight: "800" }
});
