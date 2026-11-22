import { DataPacket_Kind } from "livekit-server-sdk";
import { ROOM, currentUser, fail, rooms } from "@/lib/server";

// Administrador silencia ou deixa surdo alguém da sala.
// A ordem sai do servidor: o app da pessoa só obedece mensagens sem remetente,
// então nenhum participante consegue forjar isso de dentro da sala.
export async function POST(request: Request) {
  if (!(await currentUser())?.is_admin) return fail("Só o administrador", 403);
  const body = await request.json().catch(() => null);
  const identity = String(body?.identity ?? "");
  const action = body?.action;
  if (!identity || (action !== "mute" && action !== "deafen")) return fail("Ação inválida", 400);

  try {
    await rooms().sendData(ROOM, new TextEncoder().encode(action), DataPacket_Kind.RELIABLE, {
      destinationIdentities: [identity],
      topic: "mod",
    });
  } catch {
    return fail("Não deu para falar com a sala", 502);
  }
  return Response.json({ ok: true });
}
