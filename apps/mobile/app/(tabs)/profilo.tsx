import { colors, radii, spacing } from "@vsc-training/design-tokens";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "../../components/Logo";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

export default function ProfileScreen() {
  const { session } = useAuth();
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Logo variant="mark" width={52} />
        <Text style={styles.title}>Profilo</Text>
        <View style={styles.card}>
          <Text style={styles.label}>ACCOUNT</Text>
          <Text style={styles.email}>{session?.user.email ?? "Modalità demo locale"}</Text>
        </View>
        {session ? (
          <TouchableOpacity style={styles.button} onPress={() => supabase?.auth.signOut()}>
            <Text style={styles.buttonText}>Esci</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, padding: spacing.lg },
  kicker: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1.6, marginTop: spacing.md },
  title: { fontSize: 32, fontWeight: "800", color: colors.text, marginTop: 8 },
  card: {
    marginTop: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    padding: spacing.lg
  },
  label: { color: colors.primary, fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  email: { color: colors.text, fontSize: 16, marginTop: 6 },
  button: {
    marginTop: spacing.lg,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  buttonText: { color: colors.primary, fontSize: 15, fontWeight: "800" }
});
