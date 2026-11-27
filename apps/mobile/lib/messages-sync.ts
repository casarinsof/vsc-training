import { supabase } from "./supabase";

export interface Conversation {
  id: string;
  coachId: string;
  athleteId: string;
}

export interface ChatMessage {
  id: string;
  body: string;
  senderId: string;
  readAt: string | null;
  createdAt: string;
}

interface MessageRow {
  id: string;
  body: string;
  sender_id: string;
  read_at: string | null;
  created_at: string;
}

export const PAGE_SIZE = 50;

function client() {
  if (!supabase) throw new Error("Connessione non configurata.");
  return supabase;
}

function map(r: MessageRow): ChatMessage {
  return { id: r.id, body: r.body, senderId: r.sender_id, readAt: r.read_at, createdAt: r.created_at };
}

/** Restituisce la conversazione con il coach e il suo nome, o null se l'atleta non ha un coach collegato. */
export async function openCoachConversation(
  athleteId: string
): Promise<{ conversation: Conversation; coachName: string } | null> {
  const db = client();
  const { data: link, error } = await db
    .from("coach_athletes")
    .select("coach_id")
    .eq("athlete_id", athleteId)
    .limit(1)
    .maybeSingle<{ coach_id: string }>();
  if (error) throw new Error(error.message);
  if (!link) return null;

  const { data: conv, error: convError } = await db.rpc("get_or_create_conversation", { p_other: link.coach_id });
  if (convError) throw new Error(convError.message);
  const row = (Array.isArray(conv) ? conv[0] : conv) as { id: string; coach_id: string; athlete_id: string };

  const { data: profile } = await db
    .from("profiles")
    .select("full_name")
    .eq("id", link.coach_id)
    .maybeSingle<{ full_name: string | null }>();

  return {
    conversation: { id: row.id, coachId: row.coach_id, athleteId: row.athlete_id },
    coachName: profile?.full_name?.trim() || "Il tuo coach"
  };
}

/** Messaggi dal più recente; con `before` carica quelli più vecchi di quella data. */
export async function listMessages(conversationId: string, before?: string): Promise<ChatMessage[]> {
  let q = client()
    .from("messages")
    .select("id,body,sender_id,read_at,created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q.returns<MessageRow[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map(map);
}

export async function sendMessage(conversationId: string, senderId: string, body: string): Promise<ChatMessage> {
  const { data, error } = await client()
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: senderId, body })
    .select("id,body,sender_id,read_at,created_at")
    .single<MessageRow>();
  if (error) throw new Error(error.message);
  return map(data);
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const { error } = await client().rpc("mark_conversation_read", { p_conversation_id: conversationId });
  if (error) throw new Error(error.message);
}

export async function unreadCount(): Promise<number> {
  const { data, error } = await client().rpc("unread_messages_count");
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}
