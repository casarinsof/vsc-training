import { useCallback, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@vsc-training/design-tokens";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { useAuth } from "../lib/auth";
import {
  MAX_FILES,
  MAX_VIDEO_SECONDS,
  authorNames,
  checkFile,
  deleteComment,
  listComments,
  postComment,
  signedUrls,
  type Attachment,
  type Comment,
  type PickedFile
} from "../lib/comments-sync";

const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

function relativeTime(iso: string): string {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "adesso";
  if (min < 60) return `${min} min fa`;
  const hm = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `oggi ${hm}`;
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `ieri ${hm}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${hm}`;
}

function duration(s: number | null): string {
  if (s === null) return "";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

function confirmAction(message: string, confirmLabel: string): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(typeof window !== "undefined" && window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert("Conferma", message, [
      { text: "Annulla", style: "cancel", onPress: () => resolve(false) },
      { text: confirmLabel, style: "destructive", onPress: () => resolve(true) }
    ])
  );
}

function toPicked(asset: ImagePicker.ImagePickerAsset): PickedFile {
  const kind = asset.type === "video" ? "video" : "image";
  const mimeType = asset.mimeType ?? (kind === "video" ? "video/mp4" : "image/jpeg");
  return {
    uri: asset.uri,
    kind,
    mimeType,
    fileName: asset.fileName ?? "",
    sizeBytes: asset.fileSize ?? 0,
    durationSeconds: asset.duration ? asset.duration / 1000 : null
  };
}

/** Commenti dell'allenamento con foto e video, tra atleta e coach. */
export function WorkoutMedia({ athleteWorkoutId }: { athleteWorkoutId: string }) {
  const { session } = useAuth();
  const me = session?.user.id ?? "";
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<PickedFile[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ kind: "image" | "video"; url: string } | null>(null);
  const urlTimes = useRef<Record<string, number>>({});

  const load = useCallback(async () => {
    try {
      const list = await listComments(athleteWorkoutId);
      setComments(list);
      setLoadError(null);
      const others = Array.from(new Set(list.map((c) => c.authorId).filter((id) => id !== me)));
      authorNames(others).then(setNames).catch(() => {});
      const now = Date.now();
      const need = list
        .flatMap((c) => c.attachments.map((a) => a.storagePath))
        .filter((p) => !urlTimes.current[p] || now - urlTimes.current[p] > 50 * 60000);
      if (need.length > 0) {
        const fresh = await signedUrls(need);
        for (const p of Object.keys(fresh)) urlTimes.current[p] = now;
        setUrls((cur) => ({ ...cur, ...fresh }));
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Errore di caricamento.");
      setComments((cur) => cur ?? []);
    }
  }, [athleteWorkoutId, me]);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, 15000);
      return () => clearInterval(t);
    }, [load])
  );

  function addFiles(assets: ImagePicker.ImagePickerAsset[]) {
    setSendError(null);
    const accepted: PickedFile[] = [];
    for (const asset of assets) {
      const f = toPicked(asset);
      const problem = checkFile(f);
      if (problem) {
        setSendError(`${asset.fileName ?? "File"}: ${problem}`);
        continue;
      }
      accepted.push(f);
    }
    setPending((cur) => [...cur, ...accepted].slice(0, MAX_FILES));
    if (pending.length + accepted.length > MAX_FILES) setSendError(`Puoi allegare al massimo ${MAX_FILES} file.`);
  }

  async function pickFromLibrary() {
    if (pending.length >= MAX_FILES) {
      setSendError(`Puoi allegare al massimo ${MAX_FILES} file.`);
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permesso negato", "Consenti l'accesso alla galleria per allegare foto o video.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      selectionLimit: MAX_FILES - pending.length,
      videoMaxDuration: MAX_VIDEO_SECONDS,
      quality: 0.7
    });
    if (!result.canceled) addFiles(result.assets);
  }

  async function takePhoto() {
    if (pending.length >= MAX_FILES) {
      setSendError(`Puoi allegare al massimo ${MAX_FILES} file.`);
      return;
    }
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permesso negato", "Consenti l'accesso alla fotocamera per scattare foto o girare video.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images", "videos"],
      videoMaxDuration: MAX_VIDEO_SECONDS,
      quality: 0.7
    });
    if (!result.canceled) addFiles(result.assets);
  }

  async function send() {
    const body = text.trim();
    if ((!body && pending.length === 0) || busy) return;
    setSendError(null);
    setBusy(pending.length > 0 ? `Caricamento 1 di ${pending.length}…` : "Invio…");
    try {
      await postComment(me, athleteWorkoutId, body, pending, (done, total) =>
        setBusy(`Caricamento ${done} di ${total}…`)
      );
      setText("");
      setPending([]);
      await load();
    } catch (e) {
      setSendError(`Invio non riuscito. ${e instanceof Error ? e.message : ""} Riprova.`);
    }
    setBusy(null);
  }

  async function remove(c: Comment) {
    const ok = await confirmAction("Eliminare questo commento?", "Elimina");
    if (!ok) return;
    try {
      await deleteComment(c);
      await load();
    } catch (e) {
      setSendError(`Eliminazione non riuscita. ${e instanceof Error ? e.message : ""}`);
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Commenti</Text>

      {comments === null ? (
        <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.md }} />
      ) : (
        <>
          {loadError ? (
            <TouchableOpacity onPress={load}>
              <Text style={styles.error}>Impossibile caricare i commenti. Tocca per riprovare.</Text>
            </TouchableOpacity>
          ) : null}
          {comments.length === 0 && !loadError ? <Text style={styles.empty}>Nessun commento.</Text> : null}
          {comments.map((c) => {
            const mine = c.authorId === me;
            return (
              <View key={c.id} style={styles.comment}>
                <View style={styles.head}>
                  <Text style={[styles.author, mine && { color: colors.primaryBright }]}>
                    {mine ? "Tu" : (names[c.authorId] ?? "Coach")}
                  </Text>
                  <Text style={styles.time}>{relativeTime(c.createdAt)}</Text>
                  <View style={{ flex: 1 }} />
                  {mine ? (
                    <TouchableOpacity onPress={() => remove(c)} accessibilityLabel="Elimina commento" hitSlop={10}>
                      <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                    </TouchableOpacity>
                  ) : null}
                </View>
                {c.body ? <Text style={styles.body}>{c.body}</Text> : null}
                {c.attachments.length > 0 ? (
                  <View style={styles.grid}>
                    {c.attachments.map((a) => (
                      <Tile key={a.id} a={a} url={urls[a.storagePath]} onOpen={(url) => setViewer({ kind: a.kind, url })} />
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
        </>
      )}

      {pending.length > 0 ? (
        <View style={styles.grid}>
          {pending.map((f, i) => (
            <View key={`${f.uri}-${i}`} style={styles.tile}>
              {f.kind === "image" ? (
                <Image source={{ uri: f.uri }} style={styles.tileImg} />
              ) : (
                <View style={[styles.tileImg, styles.videoTile]}>
                  <Ionicons name="videocam" size={26} color={colors.text} />
                  <Text style={styles.dur}>{duration(f.durationSeconds)}</Text>
                </View>
              )}
              <TouchableOpacity
                style={styles.removeBtn}
                onPress={() => setPending((cur) => cur.filter((_, idx) => idx !== i))}
                accessibilityLabel="Rimuovi allegato"
              >
                <Ionicons name="close" size={12} color={colors.onPrimary} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}

      {sendError ? <Text style={styles.error}>{sendError}</Text> : null}
      {busy ? <Text style={styles.busy}>{busy}</Text> : null}

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          placeholder="Scrivi un commento"
          placeholderTextColor={colors.textMuted}
          value={text}
          onChangeText={setText}
          multiline
          editable={!busy}
        />
        <TouchableOpacity style={styles.attach} onPress={pickFromLibrary} disabled={!!busy} accessibilityLabel="Foto o video">
          <Ionicons name="images-outline" size={20} color={colors.text} />
        </TouchableOpacity>
        {Platform.OS !== "web" ? (
          <TouchableOpacity style={styles.attach} onPress={takePhoto} disabled={!!busy} accessibilityLabel="Fotocamera">
            <Ionicons name="camera-outline" size={20} color={colors.text} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[styles.send, (!!busy || (!text.trim() && pending.length === 0)) && { opacity: 0.4 }]}
          onPress={send}
          disabled={!!busy || (!text.trim() && pending.length === 0)}
          accessibilityLabel="Invia commento"
        >
          <Ionicons name="arrow-up" size={20} color={colors.onPrimary} />
        </TouchableOpacity>
      </View>
      <Text style={styles.hint}>Foto e video brevi (max 60 secondi, 50 MB).</Text>

      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.viewer}>
          {viewer?.kind === "image" ? (
            <Image source={{ uri: viewer.url }} style={styles.viewerImg} resizeMode="contain" />
          ) : viewer ? (
            <VideoPlayer url={viewer.url} />
          ) : null}
          <TouchableOpacity style={styles.close} onPress={() => setViewer(null)} accessibilityLabel="Chiudi">
            <Ionicons name="close" size={26} color={colors.text} />
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

function Tile({ a, url, onOpen }: { a: Attachment; url?: string; onOpen: (url: string) => void }) {
  return (
    <TouchableOpacity style={styles.tile} disabled={!url} onPress={() => url && onOpen(url)}>
      {a.kind === "image" ? (
        url ? (
          <Image source={{ uri: url }} style={styles.tileImg} />
        ) : (
          <View style={[styles.tileImg, styles.videoTile]}>
            <ActivityIndicator color={colors.textMuted} />
          </View>
        )
      ) : (
        <View style={[styles.tileImg, styles.videoTile]}>
          <Ionicons name="play-circle" size={34} color={colors.text} />
          <Text style={styles.dur}>{duration(a.durationSeconds) || "Video"}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

function VideoPlayer({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.play();
  });
  return <VideoView player={player} style={styles.viewerImg} nativeControls contentFit="contain" />;
}

const TILE = 76;

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.xl },
  title: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: spacing.sm },
  empty: { color: colors.textMuted, fontSize: 14, marginBottom: spacing.md },
  comment: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  author: { color: colors.text, fontSize: 13, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  body: { color: colors.text, fontSize: 15, lineHeight: 22, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  tile: { width: TILE, height: TILE },
  tileImg: { width: TILE, height: TILE, borderRadius: radii.sm, backgroundColor: colors.surfaceRaised },
  videoTile: { alignItems: "center", justifyContent: "center" },
  dur: { color: colors.text, fontSize: 11, fontWeight: "700", marginTop: 2 },
  removeBtn: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.sm },
  busy: { color: colors.textMuted, fontSize: 13, marginTop: spacing.sm },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    marginTop: spacing.md
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 21,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15
  },
  attach: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center"
  },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  hint: { color: colors.textMuted, fontSize: 11, marginTop: 6 },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", alignItems: "center", justifyContent: "center" },
  viewerImg: { width: "100%", height: "80%" },
  close: { position: "absolute", top: 48, right: 20, width: 40, height: 40, alignItems: "center", justifyContent: "center" }
});
