import { supabase } from "./supabase";

export const BUCKET = "athlete-media";
export const MAX_VIDEO_SECONDS = 60;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILES = 4;
export const ALLOWED_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "video/mp4",
  "video/quicktime"
];

export interface Attachment {
  id: string;
  kind: "image" | "video";
  storagePath: string;
  caption: string;
  sizeBytes: number;
  durationSeconds: number | null;
}

export interface Comment {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
  blockId: string | null;
  attachments: Attachment[];
}

export interface PickedFile {
  uri: string;
  kind: "image" | "video";
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number | null;
}

interface AttachmentRow {
  id: string;
  kind: string;
  storage_path: string;
  caption: string | null;
  size_bytes: number | string | null;
  duration_seconds?: number | null;
}

interface CommentRow {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  athlete_workout_block_id: string | null;
  media_attachments: AttachmentRow[] | null;
}

function client() {
  if (!supabase) throw new Error("Connessione non configurata.");
  return supabase;
}

const withDuration =
  "id,author_id,body,created_at,athlete_workout_block_id,media_attachments(id,kind,storage_path,caption,size_bytes,duration_seconds)";
const withoutDuration = "id,author_id,body,created_at,athlete_workout_block_id,media_attachments(id,kind,storage_path,caption,size_bytes)";
let durationColumn = true;

function mapComment(r: CommentRow): Comment {
  return {
    id: r.id,
    authorId: r.author_id,
    body: r.body,
    createdAt: r.created_at,
    blockId: r.athlete_workout_block_id ?? null,
    attachments: (r.media_attachments ?? []).map((a) => ({
      id: a.id,
      kind: a.kind === "video" ? "video" : "image",
      storagePath: a.storage_path,
      caption: a.caption ?? "",
      sizeBytes: Number(a.size_bytes ?? 0),
      durationSeconds: a.duration_seconds ?? null
    }))
  };
}

export async function listComments(athleteWorkoutId: string, blockId: string | null = null): Promise<Comment[]> {
  const run = (cols: string) => {
    const q = client().from("workout_comments").select(cols).eq("athlete_workout_id", athleteWorkoutId);
    return (blockId ? q.eq("athlete_workout_block_id", blockId) : q.is("athlete_workout_block_id", null))
      .order("created_at", { ascending: true })
      .returns<CommentRow[]>();
  };
  let res = await run(durationColumn ? withDuration : withoutDuration);
  if (res.error && durationColumn && /duration_seconds/.test(res.error.message)) {
    durationColumn = false;
    res = await run(withoutDuration);
  }
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []).map(mapComment);
}

export async function authorNames(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { data } = await client().from("profiles").select("id,full_name").in("id", ids);
  const out: Record<string, string> = {};
  for (const p of (data ?? []) as Array<{ id: string; full_name: string | null }>) {
    if (p.full_name?.trim()) out[p.id] = p.full_name.trim();
  }
  return out;
}

export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await client().storage.from(BUCKET).createSignedUrls(paths, 3600);
  if (error) throw new Error(error.message);
  const out: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
  }
  return out;
}

/** Controlli lato app prima dell'invio; restituisce il messaggio di errore o null. */
export function checkFile(f: Pick<PickedFile, "kind" | "mimeType" | "sizeBytes" | "durationSeconds">): string | null {
  if (f.mimeType && !ALLOWED_MIME.includes(f.mimeType.toLowerCase())) {
    return "Formato non supportato. Usa foto JPG, PNG, WebP, HEIC o video MP4/MOV.";
  }
  if (f.sizeBytes > MAX_FILE_BYTES) return "Il file supera i 50 MB.";
  if (f.kind === "video" && f.durationSeconds !== null && f.durationSeconds > MAX_VIDEO_SECONDS) {
    return "Il video dura più di 60 secondi.";
  }
  return null;
}

function extFor(mime: string, name: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
    "video/mp4": "mp4",
    "video/quicktime": "mov"
  };
  return map[mime.toLowerCase()] ?? (name.split(".").pop() || "bin").toLowerCase();
}

function uuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

async function upload(athleteId: string, athleteWorkoutId: string, f: PickedFile): Promise<string> {
  const path = `${athleteId}/${athleteWorkoutId}/${uuid()}.${extFor(f.mimeType, f.fileName)}`;
  const buffer = await (await fetch(f.uri)).arrayBuffer();
  const { error } = await client().storage.from(BUCKET).upload(path, buffer, { contentType: f.mimeType, upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

/** Carica i file in sequenza, poi crea commento e allegati. In caso di errore ripulisce quanto creato. */
export async function postComment(
  athleteId: string,
  athleteWorkoutId: string,
  body: string,
  files: PickedFile[],
  onProgress?: (done: number, total: number) => void,
  blockId: string | null = null
): Promise<void> {
  const db = client();
  const uploaded: Array<{ file: PickedFile; path: string }> = [];
  let commentId: string | null = null;
  try {
    for (let i = 0; i < files.length; i++) {
      onProgress?.(i + 1, files.length);
      uploaded.push({ file: files[i], path: await upload(athleteId, athleteWorkoutId, files[i]) });
    }
    const { data, error } = await db
      .from("workout_comments")
      .insert({ athlete_workout_id: athleteWorkoutId, author_id: athleteId, body, athlete_workout_block_id: blockId })
      .select("id")
      .single<{ id: string }>();
    if (error) throw new Error(error.message);
    commentId = data.id;

    if (uploaded.length > 0) {
      const rows = uploaded.map(({ file, path }) => ({
        comment_id: data.id,
        owner_id: athleteId,
        kind: file.kind,
        storage_path: path,
        caption: "",
        size_bytes: file.sizeBytes,
        ...(durationColumn ? { duration_seconds: file.durationSeconds === null ? null : Math.round(file.durationSeconds) } : {})
      }));
      let res = await db.from("media_attachments").insert(rows);
      if (res.error && durationColumn && /duration_seconds/.test(res.error.message)) {
        durationColumn = false;
        res = await db.from("media_attachments").insert(rows.map(({ duration_seconds: _d, ...r }) => r));
      }
      if (res.error) throw new Error(res.error.message);
    }
  } catch (e) {
    if (commentId) await db.from("workout_comments").delete().eq("id", commentId);
    if (uploaded.length > 0) await db.storage.from(BUCKET).remove(uploaded.map((u) => u.path));
    throw e;
  }
}

export async function deleteComment(comment: Comment): Promise<void> {
  const db = client();
  const { error } = await db.from("workout_comments").delete().eq("id", comment.id);
  if (error) throw new Error(error.message);
  const paths = comment.attachments.map((a) => a.storagePath);
  if (paths.length > 0) await db.storage.from(BUCKET).remove(paths);
}
