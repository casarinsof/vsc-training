import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { initials } from "@/lib/athlete-types";

export type InboxThread = {
  athleteId: string;
  athleteName: string;
  initials: string;
  conversationId: string | null;
  lastBody: string | null;
  lastAt: string | null;
  lastFromCoach: boolean;
  unread: number;
};

export type ChatMessage = {
  id: string;
  body: string;
  senderId: string;
  fromCoach: boolean;
  createdAt: string;
  readAt: string | null;
};

type MessageRow = { id: string; body: string; sender_id: string; created_at: string; read_at: string | null };

function toMessage(row: MessageRow, coachId: string): ChatMessage {
  return {
    id: row.id,
    body: row.body,
    senderId: row.sender_id,
    fromCoach: row.sender_id === coachId,
    createdAt: row.created_at,
    readAt: row.read_at,
  };
}

export async function loadInbox(supabase: SupabaseClient, coachId: string): Promise<InboxThread[]> {
  const { data, error } = await supabase.rpc("coach_inbox");
  if (error) throw error;
  type Row = {
    athlete_id: string;
    athlete_name: string;
    conversation_id: string | null;
    last_body: string | null;
    last_at: string | null;
    last_sender_id: string | null;
    unread_count: number;
  };
  return ((data ?? []) as Row[]).map((r) => ({
    athleteId: r.athlete_id,
    athleteName: r.athlete_name,
    initials: initials(r.athlete_name),
    conversationId: r.conversation_id,
    lastBody: r.last_body,
    lastAt: r.last_at,
    lastFromCoach: r.last_sender_id === coachId,
    unread: r.unread_count,
  }));
}

export async function unreadCount(supabase: SupabaseClient): Promise<number> {
  const { data, error } = await supabase.rpc("unread_messages_count");
  if (error) throw error;
  return (data as number) ?? 0;
}

type DbError = { code?: string; message?: string };

export async function getConversationId(
  supabase: SupabaseClient,
  athleteId: string,
): Promise<{ id: string; error?: undefined } | { error: DbError; id?: undefined }> {
  const { data, error } = await supabase.rpc("get_or_create_conversation", { p_other: athleteId });
  if (error) return { error };
  const row = Array.isArray(data) ? data[0] : data;
  return { id: (row as { id: string }).id };
}

export async function listMessages(
  supabase: SupabaseClient,
  coachId: string,
  conversationId: string,
  before: string | null,
  limit: number,
): Promise<ChatMessage[]> {
  let q = supabase
    .from("messages")
    .select("id, body, sender_id, created_at, read_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as MessageRow[]).reverse().map((r) => toMessage(r, coachId));
}

export async function sendMessage(
  supabase: SupabaseClient,
  coachId: string,
  conversationId: string,
  body: string,
): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: coachId, body })
    .select("id, body, sender_id, created_at, read_at")
    .single();
  if (error) throw error;
  return toMessage(data as MessageRow, coachId);
}

export async function markRead(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<{ updated: number; error?: undefined } | { error: DbError; updated?: undefined }> {
  const { data, error } = await supabase.rpc("mark_conversation_read", { p_conversation_id: conversationId });
  if (error) return { error };
  return { updated: (data as number) ?? 0 };
}
