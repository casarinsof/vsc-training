import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import Constants from "expo-constants";
import { AppState, Platform } from "react-native";

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;

// In sviluppo, se l'URL punta a Supabase locale, ricava l'indirizzo giusto in automatico:
// - web (browser sul Mac): 127.0.0.1:54321
// - telefono (Expo Go): passa dal server Metro (LAN o tunnel) sul percorso /supabase,
//   inoltrato a Supabase locale da metro.config.js
function resolveSupabaseUrl(raw: string | undefined) {
  if (!raw || !__DEV__) return raw;
  const match = raw.match(/^https?:\/\/([^/:]+)/);
  if (!match || !LOCAL_HOST.test(match[1])) return raw;
  if (Platform.OS === "web") {
    // Browser sul Mac: Supabase diretto. Browser del telefono (tunnel): proxy /supabase di Metro.
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const onMac = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    return onMac || !origin ? "http://127.0.0.1:54321" : `${origin}/supabase`;
  }
  const hostUri = Constants.expoConfig?.hostUri;
  if (!hostUri) return raw;
  const host = hostUri.split("/")[0];
  const isLan = LOCAL_HOST.test(host.split(":")[0]);
  return `${isLan ? "http" : "https"}://${host}/supabase`;
}

const supabaseUrl = resolveSupabaseUrl(process.env.EXPO_PUBLIC_SUPABASE_URL);
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (__DEV__) console.log("[supabase] url:", supabaseUrl);

export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = hasSupabaseConfig
  ? createClient(supabaseUrl as string, supabaseAnonKey as string, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false
      }
    })
  : null;

if (supabase) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
