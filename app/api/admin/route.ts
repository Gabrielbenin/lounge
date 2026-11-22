import { ROOM, currentUser, db, fail, rooms } from "@/lib/server";

export async function GET() {
  if (!(await currentUser())?.is_admin) return fail("Só o administrador", 403);
  const { data, error } = await db()
    .select("username, display_name, approved, is_admin, created_at")
    .order("approved")
    .order("created_at");
  if (error) return fail("Erro no banco de dados", 500);
  return Response.json({ users: data });
}

export async function POST(request: Request) {
  if (!(await currentUser())?.is_admin) return fail("Só o administrador", 403);
  const body = await request.json().catch(() => null);
  const username = String(body?.username ?? "");

  if (body?.action === "rename") {
    const name = String(body?.name ?? "").trim().slice(0, 32);
    if (!name) return fail("O nome não pode ficar vazio", 400);
    const { error } = await db().update({ display_name: name }).eq("username", username);
    if (error) return fail("Erro no banco de dados", 500);
    // Troca na hora para quem já está na sala (em todos os aparelhos da pessoa).
    const service = rooms();
    const people = await service.listParticipants(ROOM).catch(() => []);
    await Promise.all(
      people
        .filter((p) => p.identity === username || p.identity.startsWith(`${username}#`))
        .map((p) => service.updateParticipant(ROOM, p.identity, { name }).catch(() => {})),
    );
    return Response.json({ ok: true });
  }

  const query =
    body?.action === "approve"
      ? db().update({ approved: true }).eq("username", username)
      : body?.action === "remove"
        ? db().delete().eq("username", username).eq("is_admin", false) // admin não se remove
        : null;
  if (!query) return fail("Ação inválida", 400);

  const { error } = await query;
  if (error) return fail("Erro no banco de dados", 500);
  return Response.json({ ok: true });
}
