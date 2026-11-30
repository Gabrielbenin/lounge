import { AccessToken } from "livekit-server-sdk";
import { ROOM, currentUser, env, fail, rooms as roomService } from "@/lib/server";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return fail("Entre na sua conta de novo", 401);
  if (!user.approved) return fail("Sua conta ainda não foi aprovada", 403);

  // Cada aparelho entra como "usuario#aparelho". O "#" não existe em nomes de usuário,
  // então ninguém consegue se passar por outra conta escolhendo o código do aparelho.
  const body = await request.json().catch(() => null);
  const device = /^[a-z0-9]{6,16}$/.test(body?.device ?? "") ? body.device : "web";
  const identity = `${user.username}#${device}`;
  const key = env("LIVEKIT_API_KEY");
  const secret = env("LIVEKIT_API_SECRET");

  // Preferência da conta: ao entrar por aqui, tirar da sala os outros aparelhos dela.
  if (user.kick_others) {
    const rooms = roomService();
    const people = await rooms.listParticipants(ROOM).catch(() => []);
    await Promise.all(
      people
        .filter(
          (p) =>
            p.identity !== identity &&
            (p.identity === user.username || p.identity.startsWith(`${user.username}#`)),
        )
        .map((p) => rooms.removeParticipant(ROOM, p.identity).catch(() => {})),
    );
  }

  const token = new AccessToken(key, secret, {
    identity,
    name: user.display_name,
    metadata: user.avatar_at ?? "", // versão da foto, para os outros montarem a URL
    // app: entrou pelo app de Windows (o celular do mesmo dono mostra o botão Espaço).
    attributes: { device: body?.mobile ? "mobile" : "desktop", ...(body?.app ? { app: "1" } : {}) },
    ttl: "12h",
  });
  // canUpdateOwnMetadata: deixa a pessoa publicar "surdo" e "assistindo quem" para os outros.
  token.addGrant({ roomJoin: true, room: ROOM, canUpdateOwnMetadata: true });
  // now: relógio do servidor, para a música tocar no mesmo ponto em todos os aparelhos.
  return Response.json({ token: await token.toJwt(), url: env("LIVEKIT_URL"), now: Date.now() });
}
