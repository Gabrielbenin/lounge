import { currentUser, db, fail } from "@/lib/server";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  const me = await currentUser();
  if (!me?.approved) return fail("Sem acesso", 401);

  const { username } = await params;
  const { data } = await db().select("avatar").eq("username", username).maybeSingle();
  const match = /^data:(image\/[a-z]+);base64,(.+)$/.exec(data?.avatar ?? "");
  if (!match) return fail("Sem foto", 404);

  // A URL leva ?v=<data da foto>, então dá para cachear por bastante tempo.
  return new Response(Buffer.from(match[2], "base64"), {
    headers: { "Content-Type": match[1], "Cache-Control": "private, max-age=604800" },
  });
}
