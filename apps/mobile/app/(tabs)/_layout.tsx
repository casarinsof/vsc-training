import { Ionicons } from "@expo/vector-icons";
import { colors } from "@vsc-training/design-tokens";
import { Tabs } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { hasSupabaseConfig } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import { unreadCount } from "../../lib/messages-sync";

const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: "barbell",
  progressi: "stats-chart",
  messaggi: "chatbubble-ellipses",
  profilo: "person"
};

export default function TabLayout() {
  const { session } = useAuth();
  const [unread, setUnread] = useState(0);
  const userId = session?.user.id;

  const refreshUnread = useCallback(async () => {
    if (!hasSupabaseConfig || !userId) return;
    try {
      setUnread(await unreadCount());
    } catch {
      /* mantiene l'ultimo valore */
    }
  }, [userId]);

  // Ogni 30 secondi; la tab Messaggi aggiorna anche al cambio di tab (vedi navigation listener).
  useEffect(() => {
    refreshUnread();
    const t = setInterval(refreshUnread, 30000);
    return () => clearInterval(t);
  }, [refreshUnread]);

  return (
    <Tabs screenOptions={({ route }) => ({
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.textMuted,
      tabBarBadgeStyle: { backgroundColor: colors.primary, color: colors.onPrimary },
      tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 82, paddingTop: 8 },
      tabBarLabelStyle: { fontSize: 10, fontWeight: "600", marginBottom: 8 },
      tabBarIcon: ({ color, size }) => <Ionicons name={icons[route.name] ?? "ellipse"} color={color} size={size} />
    })}>
      <Tabs.Screen name="index" options={{ title: "Allenamenti" }} />
      <Tabs.Screen name="progressi" options={{ title: "Progressi" }} />
      <Tabs.Screen
        name="messaggi"
        options={{ title: "Messaggi", tabBarBadge: unread > 0 ? unread : undefined }}
        listeners={{ blur: () => setTimeout(refreshUnread, 800), focus: () => setTimeout(refreshUnread, 800) }}
      />
      <Tabs.Screen name="profilo" options={{ title: "Profilo" }} />
    </Tabs>
  );
}
