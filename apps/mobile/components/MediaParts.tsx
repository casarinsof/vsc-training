import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii } from "@vsc-training/design-tokens";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { ActivityIndicator, Alert, Image, Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MAX_FILES, MAX_VIDEO_SECONDS, checkFile, type Attachment, type PickedFile } from "../lib/comments-sync";

export function duration(s: number | null): string {
  if (s === null) return "";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

function toPicked(asset: ImagePicker.ImagePickerAsset): PickedFile {
  const kind = asset.type === "video" ? "video" : "image";
  return {
    uri: asset.uri,
    kind,
    mimeType: asset.mimeType ?? (kind === "video" ? "video/mp4" : "image/jpeg"),
    fileName: asset.fileName ?? "",
    sizeBytes: asset.fileSize ?? 0,
    durationSeconds: asset.duration ? asset.duration / 1000 : null
  };
}

/** Gestione file in attesa di invio: galleria, fotocamera, controlli e rimozione. */
export function usePendingFiles() {
  const [pending, setPending] = useState<PickedFile[]>([]);
  const [error, setError] = useState<string | null>(null);

  function add(assets: ImagePicker.ImagePickerAsset[]) {
    setError(null);
    const accepted: PickedFile[] = [];
    for (const asset of assets) {
      const f = toPicked(asset);
      const problem = checkFile(f);
      if (problem) {
        setError(`${asset.fileName ?? "File"}: ${problem}`);
        continue;
      }
      accepted.push(f);
    }
    if (pending.length + accepted.length > MAX_FILES) setError(`Puoi allegare al massimo ${MAX_FILES} file.`);
    setPending((cur) => [...cur, ...accepted].slice(0, MAX_FILES));
  }

  async function fromLibrary() {
    if (pending.length >= MAX_FILES) return setError(`Puoi allegare al massimo ${MAX_FILES} file.`);
    const p = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!p.granted) {
      Alert.alert("Permesso negato", "Consenti l'accesso alla galleria per allegare foto o video.");
      return;
    }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      selectionLimit: MAX_FILES - pending.length,
      videoMaxDuration: MAX_VIDEO_SECONDS,
      quality: 0.7
    });
    if (!r.canceled) add(r.assets);
  }

  async function fromCamera() {
    if (pending.length >= MAX_FILES) return setError(`Puoi allegare al massimo ${MAX_FILES} file.`);
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) {
      Alert.alert("Permesso negato", "Consenti l'accesso alla fotocamera per scattare foto o girare video.");
      return;
    }
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images", "videos"],
      videoMaxDuration: MAX_VIDEO_SECONDS,
      quality: 0.7
    });
    if (!r.canceled) add(r.assets);
  }

  return {
    pending,
    error,
    setError,
    fromLibrary,
    fromCamera,
    remove: (i: number) => setPending((cur) => cur.filter((_, idx) => idx !== i)),
    clear: () => setPending([])
  };
}

export function PendingTiles({ files, onRemove }: { files: PickedFile[]; onRemove: (i: number) => void }) {
  if (files.length === 0) return null;
  return (
    <View style={styles.grid}>
      {files.map((f, i) => (
        <View key={`${f.uri}-${i}`} style={styles.tile}>
          {f.kind === "image" ? (
            <Image source={{ uri: f.uri }} style={styles.tileImg} />
          ) : (
            <View style={[styles.tileImg, styles.center]}>
              <Ionicons name="videocam" size={26} color={colors.text} />
              <Text style={styles.dur}>{duration(f.durationSeconds)}</Text>
            </View>
          )}
          <TouchableOpacity style={styles.removeBtn} onPress={() => onRemove(i)} accessibilityLabel="Rimuovi allegato">
            <Ionicons name="close" size={12} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

export function MediaTile({ a, url, onOpen }: { a: Attachment; url?: string; onOpen: (url: string) => void }) {
  return (
    <TouchableOpacity style={styles.tile} disabled={!url} onPress={() => url && onOpen(url)}>
      {a.kind === "image" && url ? (
        <Image source={{ uri: url }} style={styles.tileImg} />
      ) : a.kind === "image" ? (
        <View style={[styles.tileImg, styles.center]}>
          <ActivityIndicator color={colors.textMuted} />
        </View>
      ) : (
        <View style={[styles.tileImg, styles.center]}>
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

export function MediaViewer({
  viewer,
  onClose
}: {
  viewer: { kind: "image" | "video"; url: string } | null;
  onClose: () => void;
}) {
  return (
    <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer}>
        {viewer?.kind === "image" ? (
          <Image source={{ uri: viewer.url }} style={styles.viewerImg} resizeMode="contain" />
        ) : viewer ? (
          <VideoPlayer url={viewer.url} />
        ) : null}
        <TouchableOpacity style={styles.close} onPress={onClose} accessibilityLabel="Chiudi">
          <Ionicons name="close" size={26} color={colors.text} />
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const TILE = 76;
const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  tile: { width: TILE, height: TILE },
  tileImg: { width: TILE, height: TILE, borderRadius: radii.sm, backgroundColor: colors.surfaceRaised },
  center: { alignItems: "center", justifyContent: "center" },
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
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", alignItems: "center", justifyContent: "center" },
  viewerImg: { width: "100%", height: "80%" },
  close: { position: "absolute", top: 48, right: 20, width: 40, height: 40, alignItems: "center", justifyContent: "center" }
});
