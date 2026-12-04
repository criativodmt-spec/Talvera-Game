import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { GameState } from "./game";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key);

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!client) {
    if (!url || !key) throw new Error("Supabase não configurado");
    client = createClient(url, key);
  }
  return client;
}

/** Chama uma função do servidor e devolve o estado novo do jogo. */
export async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<GameState> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as GameState;
}
