import { searchYouTube, spotifyTracks } from "@/lib/music-search";
import { ROOM, currentUser, fail, rooms } from "@/lib/server";

// Estado da música fica nos metadados da sala do LiveKit: todo mundo recebe na hora,
// e quem entra depois já pega a música no ponto certo.
// id vazio = ainda não procurada no YouTube (faixa vinda do Spotify); resolve ao chegar a vez.
type Item = { k: string; id: string; title: string; by: string };
type Music = { queue: Item[]; playing: boolean; pos: number; at: number };
// Função (e não constante): cada chamada precisa de uma fila nova, senão o push vazaria entre pedidos.
const empty = (): Music => ({ queue: [], playing: false, pos: 0, at: 0 });
const MAX_QUEUE = 50;

function videoId(link: string) {
  try {
    const url = new URL(link.trim());
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    const id =
      host === "youtu.be"
        ? url.pathname.slice(1)
        : host === "youtube.com"
          ? (url.searchParams.get("v") ?? /^\/(shorts|embed|live)\/([^/]+)/.exec(url.pathname)?.[2])
          : null;
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user?.approved) return fail("Entre na sua conta de novo", 401);
  const body = await request.json().catch(() => null);

  const service = rooms();
  const [room] = await service.listRooms([ROOM]).catch(() => []);
  if (!room) return fail("Entre na sala antes de mexer na música", 409);

  let music: Music;
  try {
    music = { ...empty(), ...JSON.parse(room.metadata || "{}") };
  } catch {
    music = empty();
  }
  const now = Date.now();

  switch (body?.action) {
    case "add": {
      const text = String(body.url ?? "").trim().slice(0, 300);
      const room = MAX_QUEUE - music.queue.length;
      if (!text) return fail("Escreva o nome da música ou cole um link", 400);
      if (room <= 0) return fail("A fila está cheia", 400);
      const wasEmpty = music.queue.length === 0;
      const item = (id: string, title: string): Item => ({
        k: crypto.randomUUID().slice(0, 8),
        id,
        title: title.slice(0, 100),
        by: user.display_name,
      });

      const id = videoId(text);
      const spotify = id ? null : await spotifyTracks(text);
      if (id) {
        // oEmbed dá o título e recusa vídeo privado ou que não pode tocar fora do YouTube.
        const info = await fetch(
          `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`,
        ).catch(() => null);
        if (info && [401, 403, 404].includes(info.status))
          return fail("Esse vídeo é privado ou não deixa tocar fora do YouTube", 400);
        const title = info?.ok ? String((await info.json()).title ?? "") : "";
        music.queue.push(item(id, title || "Vídeo do YouTube"));
      } else if (spotify) {
        if (!spotify.length)
          return fail("Não consegui ler esse link do Spotify. A playlist é pública?", 400);
        music.queue.push(...spotify.slice(0, room).map((name) => item("", name)));
      } else if (/^https?:\/\//i.test(text)) {
        return fail("Aceito link do YouTube ou do Spotify, ou o nome da música", 400);
      } else {
        const hit = await searchYouTube(text);
        if (!hit) return fail("Não achei essa música no YouTube", 404);
        music.queue.push(item(hit.id, hit.title));
      }
      if (wasEmpty) Object.assign(music, { playing: true, pos: 0, at: now });
      break;
    }
    case "pause":
      if (music.playing)
        Object.assign(music, { pos: music.pos + (now - music.at) / 1000, playing: false, at: now });
      break;
    case "resume":
      if (!music.playing && music.queue.length) Object.assign(music, { playing: true, at: now });
      break;
    case "ended": // cada aparelho avisa quando o vídeo acaba; só o primeiro aviso conta
      if (body.k !== music.queue[0]?.k) return Response.json({ ok: true });
    // falls through
    case "skip":
      music.queue.shift();
      Object.assign(music, { pos: 0, at: now, playing: music.queue.length > 0 });
      break;
    case "seek": {
      // pular para um ponto da música: vale para todos
      const pos = Number(body.pos);
      if (!Number.isFinite(pos) || pos < 0 || !music.queue.length)
        return fail("Posição inválida", 400);
      Object.assign(music, { pos, at: now });
      break;
    }
    case "remove": // tira da fila (a que está tocando sai com "pular")
      music.queue = music.queue.filter((item, n) => n === 0 || item.k !== body.k);
      break;
    case "stop":
      music = empty();
      break;
    default:
      return fail("Ação inválida", 400);
  }

  // A música da vez precisa ter vídeo: procura agora; se não achar, passa para a próxima.
  while (music.queue[0] && !music.queue[0].id) {
    const hit = await searchYouTube(music.queue[0].title);
    if (hit) {
      music.queue[0].id = hit.id;
      Object.assign(music, { pos: 0, at: Date.now() }); // conta o tempo depois da busca
    } else music.queue.shift();
  }
  if (!music.queue.length) music.playing = false;

  // shortcut: lê, altera e grava sem trava; dois cliques no mesmo instante podem perder um.
  // Trocar por trava no banco se a fila começar a "comer" músicas.
  await service.updateRoomMetadata(ROOM, JSON.stringify(music));
  return Response.json({ ok: true });
}
