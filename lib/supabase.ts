import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { GameState } from "./game";

// Endereço e chave pública do projeto "talvera" no Supabase. São feitos para
// ficar no navegador (a segurança vem das regras do banco), então ficam aqui
// como padrão. As variáveis de ambiente, se existirem, têm prioridade.
const DEFAULT_URL = "https://dqcwdwxynrfhvbmtciad.supabase.co";
const DEFAULT_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRxY3dkd3h5bnJmaHZibXRjaWFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0MTE4NDIsImV4cCI6MjExMTk4Nzg0Mn0.UbSGdEdUhDXWYBqnezsIaNQzkyCJPAzRHV5Hqv2fcGU";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_ANON_KEY;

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
