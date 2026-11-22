import { createClient } from "@supabase/supabase-js";
import { RoomServiceClient } from "livekit-server-sdk";
import { cookies } from "next/headers";
import { readSession, signSession } from "./crypto";

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const COOKIE = "sala_session";
const PUBLIC = "username, display_name, approved, is_admin, avatar_at, kick_others";

export type User = {
  username: string;
  display_name: string;
  approved: boolean;
  is_admin: boolean;
  avatar_at: string | null;
  kick_others: boolean;
};

export function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} nas variáveis de ambiente`);
  return value;
}

// SUPABASE_APP_JWT tem role = sala_app: só acessa a tabela sala_users, nada do site.
// A chave anon sozinha não lê nem escreve nela (RLS + revoke).
export const db = () =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${env("SUPABASE_APP_JWT")}` } },
  }).from("sala_users");

// Lê o usuário do banco a cada chamada: remover ou desaprovar alguém vale na hora.
export async function currentUser(): Promise<User | null> {
  const name = readSession((await cookies()).get(COOKIE)?.value, env("SESSION_SECRET"));
  if (!name) return null;
  const { data } = await db().select(PUBLIC).eq("username", name).maybeSingle();
  return data as User | null;
}

export async function startSession(username: string) {
  (await cookies()).set(COOKIE, signSession(username, env("SESSION_SECRET")), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 86400,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export const fail = (error: string, status: number) =>
  Response.json({ error }, { status });

// Local usa LIVEKIT_ROOM=teste (.env.local) para não entrar na sala dos amigos durante testes.
export const ROOM = process.env.LIVEKIT_ROOM ?? "sala";

export const rooms = () =>
  new RoomServiceClient(
    env("LIVEKIT_URL").replace(/^ws/, "http"),
    env("LIVEKIT_API_KEY"),
    env("LIVEKIT_API_SECRET"),
  );
