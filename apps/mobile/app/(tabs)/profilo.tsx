import { useCallback, useState } from "react";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import { addDays, compliance, isoDate, parseIso } from "@vsc-training/shared";
import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "../../components/Logo";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { listWorkouts } from "../../lib/workouts-sync";

interface Info {
  fullName: string;
  coachName: string | null;
  startedAt: string | null;
  completedMonth: number;
  adherence30: number | null;
  daysWithCoach: number | null;
}

function initials(name: string, email: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return (email[0] ?? "?").toUpperCase();
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

type Msg = { kind: "ok" | "error"; text: string } | null;

export default function ProfileScreen() {
  const { session } = useAuth();
  const router = useRouter();
  const userId = session?.user.id ?? "";
  const email = session?.user.email ?? "";

  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<Msg>(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<Msg>(null);

  const load = useCallback(async () => {
    if (!supabase || !userId) return;
    setLoadError(null);
    try {
      const today = isoDate(new Date());
      const [profile, link, workouts] = await Promise.all([
        supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle<{ full_name: string | null }>(),
        supabase
          .from("coach_athletes")
          .select("coach_id,started_at")
          .eq("athlete_id", userId)
          .limit(1)
          .maybeSingle<{ coach_id: string; started_at: string | null }>(),
        listWorkouts(addDays(today, -89), today)
      ]);
      if (profile.error) throw new Error(profile.error.message);
      if (link.error) throw new Error(link.error.message);

      let coachName: string | null = null;
      if (link.data) {
        const { data } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("id", link.data.coach_id)
          .maybeSingle<{ full_name: string | null }>();
        coachName = data?.full_name?.trim() || "Il tuo coach";
      }

      const monthPrefix = today.slice(0, 7);
      const started = link.data?.started_at ?? null;
      let days: number | null = null;
      if (started) {
        const a = parseIso(started);
        const b = parseIso(today);
        days = Math.max(0, Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000));
      }
      const fullName = profile.data?.full_name ?? "";
      setInfo({
        fullName,
        coachName,
        startedAt: started,
        completedMonth: workouts.filter((w) => w.completedAt && w.scheduledOn.startsWith(monthPrefix)).length,
        adherence30: compliance(workouts, today, 30).pct,
        daysWithCoach: days
      });
      setName((cur) => (cur === "" ? fullName : cur));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Errore di caricamento.");
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function saveName() {
    if (!supabase) return;
    const value = name.trim();
    if (value.length < 2 || value.length > 80) {
      setNameMsg({ kind: "error", text: "Il nome deve avere da 2 a 80 caratteri." });
      return;
    }
    setNameBusy(true);
    setNameMsg(null);
    const { error } = await supabase.from("profiles").update({ full_name: value }).eq("id", userId);
    setNameBusy(false);
    if (error) {
      setNameMsg({ kind: "error", text: "Salvataggio non riuscito. Riprova." });
      return;
    }
    setName(value);
    setInfo((cur) => (cur ? { ...cur, fullName: value } : cur));
    setNameMsg({ kind: "ok", text: "Nome salvato." });
  }

  async function changePassword() {
    if (!supabase) return;
    if (pw.length < 8) {
      setPwMsg({ kind: "error", text: "La password deve avere almeno 8 caratteri." });
      return;
    }
    if (pw !== pw2) {
      setPwMsg({ kind: "error", text: "Le due password non coincidono." });
      return;
    }
    setPwBusy(true);
    setPwMsg(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setPwBusy(false);
    if (error) {
      setPwMsg({ kind: "error", text: `Cambio password non riuscito. ${error.message}` });
      return;
    }
    setPw("");
    setPw2("");
    setPwMsg({ kind: "ok", text: "Password aggiornata." });
  }

  const shownName = info?.fullName || email;
  const nameChanged = info !== null && name.trim() !== info.fullName;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.top}>
            <Text style={styles.title}>Profilo</Text>
            <Logo variant="mark" width={52} />
          </View>

          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials(info?.fullName ?? "", email)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{shownName}</Text>
              <Text style={styles.muted} numberOfLines={1}>{email}</Text>
              {info?.coachName ? <Text style={styles.muted}>Atleta di {info.coachName}</Text> : null}
            </View>
          </View>

          {loadError ? (
            <TouchableOpacity onPress={load}>
              <Text style={styles.error}>Impossibile caricare il profilo. {loadError} Tocca per riprovare.</Text>
            </TouchableOpacity>
          ) : null}

          <Text style={styles.section}>Dati personali</Text>
          <View style={styles.card}>
            <Text style={styles.label}>Nome e cognome</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={(t) => {
                setName(t);
                setNameMsg(null);
              }}
              placeholder="Nome e cognome"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="words"
            />
            <Feedback msg={nameMsg} />
            <TouchableOpacity
              style={[styles.primary, (!nameChanged || nameBusy) && { opacity: 0.5 }]}
              onPress={saveName}
              disabled={!nameChanged || nameBusy}
            >
              {nameBusy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>Salva</Text>}
            </TouchableOpacity>
          </View>

          <Text style={styles.section}>Il tuo coach</Text>
          <View style={styles.card}>
            {info === null ? (
              <Text style={styles.muted}>Caricamento...</Text>
            ) : info.coachName ? (
              <>
                <Text style={styles.cardValue}>{info.coachName}</Text>
                <TouchableOpacity style={[styles.outline, { marginTop: spacing.md }]} onPress={() => router.navigate("/messaggi")}>
                  <Text style={styles.outlineText}>Scrivi al coach</Text>
                </TouchableOpacity>
              </>
            ) : (
              <Text style={styles.muted}>Non hai ancora un coach collegato.</Text>
            )}
          </View>

          <Text style={styles.section}>Riepilogo</Text>
          <View style={styles.row}>
            <Stat value={info ? String(info.completedMonth) : "—"} label="Completati questo mese" />
            <Stat value={info?.adherence30 == null ? "—" : `${info.adherence30}%`} label="Aderenza 30 giorni" />
            <Stat value={info?.daysWithCoach == null ? "—" : String(info.daysWithCoach)} label="Giorni con il coach" />
          </View>

          <Text style={styles.section}>Sicurezza</Text>
          <View style={styles.card}>
            <Text style={styles.label}>Nuova password</Text>
            <TextInput
              style={styles.input}
              value={pw}
              onChangeText={(t) => {
                setPw(t);
                setPwMsg(null);
              }}
              secureTextEntry
              autoCapitalize="none"
              placeholder="Almeno 8 caratteri"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={[styles.label, { marginTop: spacing.md }]}>Conferma password</Text>
            <TextInput
              style={styles.input}
              value={pw2}
              onChangeText={(t) => {
                setPw2(t);
                setPwMsg(null);
              }}
              secureTextEntry
              autoCapitalize="none"
              placeholder="Ripeti la password"
              placeholderTextColor={colors.textMuted}
            />
            <Feedback msg={pwMsg} />
            <TouchableOpacity
              style={[styles.primary, (!pw || pwBusy) && { opacity: 0.5 }]}
              onPress={changePassword}
              disabled={!pw || pwBusy}
            >
              {pwBusy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>Cambia password</Text>}
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={[styles.outline, { marginTop: spacing.xl }]} onPress={() => supabase?.auth.signOut()}>
            <Text style={styles.outlineText}>Esci</Text>
          </TouchableOpacity>
          <Text style={styles.version}>VSC Training · versione {Constants.expoConfig?.version ?? "—"}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Feedback({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <Text style={[styles.feedback, { color: msg.kind === "ok" ? colors.success : colors.danger }]}>{msg.text}</Text>;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.md, paddingBottom: 48 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.text, fontSize: 28, fontWeight: "800" },
  identity: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primaryMuted,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarText: { color: colors.text, fontSize: 22, fontWeight: "800" },
  name: { color: colors.text, fontSize: 20, fontWeight: "800" },
  muted: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  section: { color: colors.text, fontSize: 16, fontWeight: "800", marginTop: spacing.lg, marginBottom: spacing.sm },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md
  },
  cardValue: { color: colors.text, fontSize: 17, fontWeight: "700" },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  input: {
    marginTop: 8,
    height: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    color: colors.text,
    paddingHorizontal: 14,
    fontSize: 15
  },
  feedback: { fontSize: 13, marginTop: spacing.sm },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.md },
  primary: {
    marginTop: spacing.md,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryText: { color: colors.onPrimary, fontSize: 15, fontWeight: "800" },
  outline: {
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  outlineText: { color: colors.primaryBright, fontSize: 15, fontWeight: "800" },
  row: { flexDirection: "row", gap: spacing.sm },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md
  },
  statValue: { color: colors.text, fontSize: 24, fontWeight: "800" },
  statLabel: { color: colors.textMuted, fontSize: 11, marginTop: 4 },
  version: { color: colors.textMuted, fontSize: 12, textAlign: "center", marginTop: spacing.md }
});
