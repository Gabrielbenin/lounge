import { hashPassword, verifyPassword } from "@/lib/crypto";
import { USERNAME_RE, db, endSession, fail, startSession } from "@/lib/server";

const MAX_PENDING = 20; // teto de contas esperando aprovação: estranhos não enchem o banco
const MAX_FAILS = 10;
const LOCK_MS = 15 * 60_000;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const action = body?.action;

  if (action === "logout") {
    await endSession();
    return Response.json({ ok: true });
  }

  const username = String(body?.username ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");

  if (action === "register") {
    if (!USERNAME_RE.test(username))
      return fail("Usuário: 3 a 20 caracteres, só letras minúsculas, números e _", 400);
    if (password.length < 8 || password.length > 200)
      return fail("A senha precisa ter pelo menos 8 caracteres", 400);

    const { count: total } = await db().select("*", { count: "exact", head: true });
    const { count: pending } = await db()
      .select("*", { count: "exact", head: true })
      .eq("approved", false);
    if ((pending ?? 0) >= MAX_PENDING)
      return fail("Cadastros fechados no momento. Avise o dono da sala.", 429);

    // A primeira conta criada vira administradora e já entra aprovada.
    const first = total === 0;
    const { error } = await db().insert({
      username,
      display_name: username,
      password_hash: hashPassword(password),
      approved: first,
      is_admin: first,
    });
    if (error?.code === "23505") return fail("Esse usuário já existe", 409);
    if (error) return fail("Erro no banco de dados", 500);

    await startSession(username);
    return Response.json({ ok: true });
  }

  if (action === "login") {
    const { data: user } = await db()
      .select("password_hash, failed_logins, locked_until")
      .eq("username", username)
      .maybeSingle();

    if (user?.locked_until && new Date(user.locked_until) > new Date())
      return fail("Muitas tentativas. Tente de novo em 15 minutos.", 429);

    if (!user || !verifyPassword(password, user.password_hash)) {
      if (user) {
        const fails = user.failed_logins + 1;
        const lock = fails >= MAX_FAILS;
        await db()
          .update({
            failed_logins: lock ? 0 : fails,
            locked_until: lock ? new Date(Date.now() + LOCK_MS).toISOString() : null,
          })
          .eq("username", username);
      }
      return fail("Usuário ou senha incorretos", 401);
    }

    await db().update({ failed_logins: 0, locked_until: null }).eq("username", username);
    await startSession(username);
    return Response.json({ ok: true });
  }

  return fail("Ação inválida", 400);
}
