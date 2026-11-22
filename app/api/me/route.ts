import { currentUser, db, fail } from "@/lib/server";

const AVATAR_RE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;

export async function GET() {
  const user = await currentUser();
  if (!user?.is_admin) return Response.json({ user });
  const { count } = await db()
    .select("*", { count: "exact", head: true })
    .eq("approved", false);
  return Response.json({ user, pending: count ?? 0 });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return fail("Entre na sua conta de novo", 401);
  const body = await request.json().catch(() => null);
  const patch: Record<string, string | boolean | null> = {};
  if (typeof body?.kick_others === "boolean") patch.kick_others = body.kick_others;

  if (typeof body?.display_name === "string") {
    const name = body.display_name.trim().slice(0, 32);
    if (!name) return fail("O nome não pode ficar vazio", 400);
    patch.display_name = name;
  }
  if (body?.avatar === null) {
    patch.avatar = null;
    patch.avatar_at = null;
  } else if (typeof body?.avatar === "string") {
    if (body.avatar.length > 80_000 || !AVATAR_RE.test(body.avatar))
      return fail("Imagem inválida ou grande demais", 400);
    patch.avatar = body.avatar;
    patch.avatar_at = new Date().toISOString();
  }

  if (!Object.keys(patch).length) return Response.json({ ok: true });
  const { error } = await db().update(patch).eq("username", user.username);
  if (error) return fail("Erro no banco de dados", 500);
  return Response.json({ ok: true });
}
