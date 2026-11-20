import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import type { CalendarStatus } from "@vsc-training/shared";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export function StatusBadge({ status }: { status: CalendarStatus }) {
  if (status === "completed")
    return (
      <View style={[styles.badge, { backgroundColor: "rgba(85,221,138,0.16)" }]}>
        <Ionicons name="checkmark" size={14} color={colors.success} />
      </View>
    );
  if (status === "missed")
    return (
      <View style={[styles.badge, { backgroundColor: "rgba(255,104,104,0.16)" }]}>
        <Ionicons name="close" size={14} color={colors.danger} />
      </View>
    );
  return (
    <View style={[styles.badge, { backgroundColor: colors.surfaceRaised }]}>
      <Ionicons name="ellipse-outline" size={12} color={colors.textMuted} />
    </View>
  );
}

export function LoadingBlock() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.errorText}>{message}</Text>
      <TouchableOpacity style={styles.retry} onPress={onRetry}>
        <Text style={styles.retryText}>Riprova</Text>
      </TouchableOpacity>
    </View>
  );
}

export function EmptyBlock({ text }: { text: string }) {
  return (
    <View style={styles.center}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  center: { alignItems: "center", paddingVertical: spacing.xl, paddingHorizontal: spacing.md },
  errorText: { color: colors.danger, fontSize: 14, textAlign: "center" },
  retry: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: 20,
    paddingVertical: 9
  },
  retryText: { color: colors.primary, fontWeight: "800", fontSize: 13 },
  emptyText: { color: colors.textMuted, fontSize: 14, textAlign: "center" }
});
