// Contas de teste para testar a sala localmente (sala "teste").
// Uso: node --env-file=.env.local scripts/testuser.mjs criar|remover
// Senha das duas: TEST_PASSWORD do .env.local. Sempre rode "remover" ao terminar.
import { randomBytes, scryptSync } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
  global: { headers: { Authorization: `Bearer ${process.env.SUPABASE_APP_JWT}` } },
  auth: { persistSession: false },
}).from("sala_users");

const hash = (password) => {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`;
};
const users = ["teste_claude", "teste_claude2"];
const action = process.argv[2];
if (!process.env.TEST_PASSWORD) throw new Error("defina TEST_PASSWORD no .env.local");

if (action === "criar") {
  const { error, status } = await db.upsert(
    users.map((username, i) => ({
      username,
      display_name: i ? "Teste Amigo" : "Teste Admin",
      password_hash: hash(process.env.TEST_PASSWORD),
      approved: true,
      is_admin: !i,
      kick_others: false,
    })),
  );
  console.log("contas de teste criar", error?.message ?? status);
} else if (action === "remover") {
  const { error, status } = await db.delete().in("username", users);
  console.log("contas de teste remover", error?.message ?? status);
} else console.log("use: criar | remover");
